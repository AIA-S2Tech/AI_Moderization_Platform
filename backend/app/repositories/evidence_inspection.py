# Checks an uploaded evidence file and lists the contents of a ZIP package (S3-10).
#
# These are BASIC checks, not a virus scan. A file that fails one is QUARANTINED. A file
# that passes stays NOT_SCANNED - never CLEAN - because no scanner has looked at it. When a
# scanner is added, it is the one that sets CLEAN.
#
# Quarantined:
#   - a Windows program, by its content (also when it is renamed to .pdf) or its extension
#   - an Office file with macros
#   - a ZIP with paths that point outside the package (../, /etc, C:\)
#   - a ZIP that unpacks to more than EVIDENCE_PACKAGE_MAX_UNPACKED_MB (zip bomb)
# Scripts (.bat, .sh, .js …) are allowed: they are normal in a source code package.
#
# A ZIP is never unpacked to disk. Every inner file is read once, in memory, to prove it
# can be read and to record its size and SHA-256. The original archive stays the only copy,
# so evidence_package_files.file_id stays NULL.
#
# Nothing is hidden: what could not be read is FAILED or SKIPPED with a reason, and the
# evidence item becomes PARTIAL or FAILED.

import hashlib
import re
import stat
import zipfile
from dataclasses import dataclass, field

CHUNK_SIZE = 1024 * 1024
PATH_MAX = 1000                  # evidence_package_files.path

OFFICE_EXTENSIONS = {"docx", "xlsx", "vsdx"}
ARCHIVE_EXTENSIONS = {"zip", "7z", "rar", "tar", "gz", "tgz", "bz2", "xz"}
PROGRAM_EXTENSIONS = {"exe", "dll", "scr", "pif", "msi", "hta", "lnk"}
PROGRAM_SIGNATURE = b"MZ"        # first bytes of every Windows program
PDF_SIGNATURE = b"%PDF-"


@dataclass
class Inspection:
    """Result of inspect_file. The statuses are evidence_items codes."""

    security_status: str = "NOT_SCANNED"
    ingestion_status: str = "COMPLETE"
    findings: list = field(default_factory=list)    # why it is quarantined
    messages: list = field(default_factory=list)    # what could not be processed
    files: list = field(default_factory=list)       # evidence_package_files values (ZIP only)

    def quarantine(self, reason):
        self.security_status = "QUARANTINED"
        self.findings.append(reason)

    def fail(self, reason):
        self.ingestion_status = "FAILED"
        self.messages.append(reason)


def _extension(path):
    name = re.split(r"[/\\]", path)[-1]
    return name.rsplit(".", 1)[1].lower() if "." in name else ""


def _is_unsafe_path(path):
    parts = re.split(r"[/\\]", path)
    return "\x00" in path or parts[0] == "" or bool(re.match(r"^[A-Za-z]:", path)) or ".." in parts


def _is_program(path, head):
    # "MZ" alone could start a text file; a real program also has a binary header.
    return _extension(path) in PROGRAM_EXTENSIONS or (head.startswith(PROGRAM_SIGNATURE) and b"\x00" in head)


def _read_entry(package, info):
    """(first bytes, sha256, size) of one inner file. Reading to the end also checks its CRC."""
    digest = hashlib.sha256()
    head, size = b"", 0
    with package.open(info) as source:
        for chunk in iter(lambda: source.read(CHUNK_SIZE), b""):
            head = head or chunk[:64]
            size += len(chunk)
            digest.update(chunk)
    return head, digest.hexdigest(), size


def _inspect_package(stream, result, max_files, max_unpacked_mb):
    try:
        package = zipfile.ZipFile(stream)
    except (zipfile.BadZipFile, ValueError, NotImplementedError, UnicodeDecodeError):
        result.fail("The ZIP package is damaged and cannot be opened.")
        return

    with package:
        entries = [info for info in package.infolist() if not info.is_dir()]
        if not entries:
            result.fail("The ZIP package is empty.")
            return
        # Checked from the directory of the ZIP, before anything is unpacked.
        if sum(info.file_size for info in entries) > max_unpacked_mb * 1024 * 1024:
            result.quarantine(f"The package unpacks to more than {max_unpacked_mb} MB.")
            result.fail("The package contents were not read.")
            return
        if len(entries) > max_files:
            result.fail(f"The package has {len(entries)} files; the limit is {max_files}. The contents were not read.")
            return

        seen = set()
        incomplete = False
        for info in entries:
            # orig_filename: the path exactly as stored (zipfile changes "\" in filename).
            path = info.orig_filename
            shown = path.replace("\x00", "")
            if _is_unsafe_path(path):
                result.quarantine(f"Unsafe path in the package: {shown[:200]}")
            if not shown or len(shown) > PATH_MAX or shown in seen:
                why = "appears more than once" if shown in seen else f"is longer than {PATH_MAX} characters"
                result.messages.append(f"Not listed, the path {why}: {shown[:200]}")
                incomplete = True
                continue
            seen.add(shown)

            row = {"path": shown, "size_bytes": info.file_size}
            result.files.append(row)
            if stat.S_ISLNK(info.external_attr >> 16):
                row.update(extraction_status="SKIPPED", failure_reason="Link to another file; not followed.")
                incomplete = True
                continue
            if info.flag_bits & 0x1:
                row.update(extraction_status="FAILED", failure_reason="The file is password-protected.")
                incomplete = True
                continue
            try:
                head, row["sha256"], row["size_bytes"] = _read_entry(package, info)
            except Exception:  # damaged data raises many types: BadZipFile, zlib.error, EOFError …
                row.update(extraction_status="FAILED", failure_reason="The file is damaged or cannot be read.")
                incomplete = True
                continue
            if _is_program(shown, head):
                result.quarantine(f"Program file in the package: {shown[:200]}")
            if _extension(shown) in ARCHIVE_EXTENSIONS:
                row.update(extraction_status="SKIPPED", failure_reason="Archive inside the package; its contents are not listed.")
                incomplete = True
            else:
                row["extraction_status"] = "EXTRACTED"

    if not any(row["extraction_status"] == "EXTRACTED" for row in result.files):
        result.fail("No file in the package could be read.")
    elif incomplete:
        result.ingestion_status = "PARTIAL"
        result.messages.append("Some files in the package were not processed; see the file list.")


def inspect_file(stream, filename, max_files, max_unpacked_mb):
    """Check one uploaded file (a seekable binary stream). Returns an Inspection."""
    result = Inspection()
    extension = _extension(filename)
    stream.seek(0)
    head = stream.read(1024)
    stream.seek(0)
    try:
        if _is_program(filename, head):
            result.quarantine("The file is a program, not a document.")
            result.fail("The file contents were not read.")
        elif extension == "zip":
            _inspect_package(stream, result, max_files, max_unpacked_mb)
        elif extension == "pdf" and PDF_SIGNATURE not in head:
            result.fail("The file is not a valid PDF.")
        elif extension in OFFICE_EXTENSIONS:
            try:
                with zipfile.ZipFile(stream) as document:
                    names = document.namelist()
            except (zipfile.BadZipFile, ValueError, NotImplementedError, UnicodeDecodeError):
                result.fail(f"The file is not a valid {extension.upper()} file, or it is password-protected.")
            else:
                if any(name.lower().endswith("vbaproject.bin") for name in names):
                    result.quarantine("The document contains macros.")
    finally:
        stream.seek(0)
    return result

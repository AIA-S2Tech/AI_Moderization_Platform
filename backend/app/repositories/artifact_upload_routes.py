# Artifact upload, new version and download (S3-37). All routes need a valid access token.
#
#   POST /api/projects/:projectId/artifacts                       upload a new artifact (multipart/form-data)
#   POST /api/projects/:projectId/artifacts/:id/versions          upload a new version of it
#   GET  /api/projects/:projectId/artifacts/:id/download          open / download a version's file
#
# Artifact design p1, p2, p6:
#   - Uploads are practitioner work or imported outputs. The author and date are recorded by
#     the system. For an imported file, only the provenance that is known is saved; when it
#     is not complete the artifact is marked INCOMPLETE ("Incomplete provenance") - nothing
#     is invented.
#   - Originals are never overwritten: every version is a new artifact_versions row with its
#     own stored file, and points to the version it was revised from (parent_version_id).
#   - A new version does not inherit any review or approval: the artifact goes to In Review
#     (Available for a supporting file), as the lead confirmed. Earlier versions, their
#     reviews and any certified copy stay as they were; open reviews of an older version
#     are not cancelled.
#   - Unsafe files (programs, Office files with macros, unsafe ZIPs) are refused.
#
# Files are stored like evidence uploads (storage.py, LOCAL) with repository_type ARTIFACT,
# under p<project>/artifacts/. The same file type and size limits as evidence apply.
# Who may upload: the evidence "upload" roles (lead, practitioner). Who may download:
# "download_artifact" (any version); client viewers only certified versions (the frozen
# certified copy). Role checks for the artifact APIs are reviewed in S3-78.

import logging
import re
from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request, send_file
from flask_jwt_extended import jwt_required
from werkzeug.exceptions import RequestEntityTooLarge

from extensions import db
from app.core.models import Capability, Project
from app.repositories.artifact_details import artifact_details
from app.repositories.artifact_routes import _deliverables, _dump_artifact, _type_labels
from app.repositories.constants import STORAGE_PROVIDER
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_inspection import inspect_file
from app.repositories.evidence_permissions import has_permission, require_evidence_permission
from app.repositories.evidence_routes import _check_files, _current_user_id
from app.repositories.models import (
    ARTIFACT_TYPE,
    Artifact,
    ArtifactStatusHistory,
    ArtifactVersion,
    CertifiedItem,
    File,
    LookupValue,
)
from app.repositories.storage import (
    delete_stored_file,
    file_extension,
    original_name,
    resolve_stored_file,
    save_upload,
)
from app.scope.models import Deliverable, MethodologyVersion

artifact_uploads_bp = Blueprint("artifact_uploads", __name__)

NAME_MAX = 255
VERSION_MAX = 20                     # artifact_versions.version_label
NOTE_MAX = 500                       # artifacts.provenance_note, artifact_versions.change_summary
DESCRIPTION_MAX = 2000
DEFAULT_TYPE = "DOCUMENT"
FIRST_VERSION = "v1.0"
VERSION_PATTERN = re.compile(r"^v?(\d+(?:\.\d+){0,3})$", re.IGNORECASE)   # 1.0, v1.1, V2

UPLOAD_ORIGINS = ("PRACTITIONER", "IMPORTED")                # artifacts.origin
VERSION_ORIGINS = ("MANUAL_UPLOAD", "CONTROLLED_REVISION", "IMPORTED")   # artifact_versions.origin
PROVENANCE = ("COMPLETE", "INCOMPLETE")
CERTIFIED_USABLE = ("CERTIFIED", "DECISION_READY")   # superseded and withdrawn ones are not


class _Invalid(Exception):
    def __init__(self, errors):
        self.errors = errors


@artifact_uploads_bp.errorhandler(RequestEntityTooLarge)
def _too_large(_err):
    return _error(f"The file is larger than {current_app.config['EVIDENCE_MAX_FILE_MB']} MB.", 413)


# ── Form fields ─────────────────────────────────────────────────────────
def _form(name):
    """A trimmed form field; None when it is left out or empty. NUL characters are dropped
    (PostgreSQL text cannot hold them)."""
    value = (request.form.get(name) or "").replace("\x00", "").strip()
    return value or None


def _length(errors, field, value, maximum):
    if value and len(value) > maximum:
        errors[field] = [f"Must be {maximum} characters or fewer."]


def _choice(errors, field, value, allowed):
    if value is not None and value not in allowed:
        errors[field] = [f"Must be one of: {', '.join(allowed)}."]


def _whole_number(errors, field):
    value = _form(field)
    if value is None:
        return None
    if not value.isdigit():
        errors[field] = ["Must be a whole number."]
        return None
    return int(value)


def _version_label(errors, value):
    """"1.1" → "v1.1", the way artifact versions are labelled."""
    match = VERSION_PATTERN.match(value or "")
    if not match:
        errors["version"] = ["Must be a version number such as 1.0 or v1.1."]
        return None
    label = f"v{match.group(1)}"
    if len(label) > VERSION_MAX:
        errors["version"] = [f"Must be {VERSION_MAX} characters or fewer."]
        return None
    return label


def _next_version(label):
    """v1.1 → v1.2; None when the label is not a plain number."""
    match = VERSION_PATTERN.match(label or "")
    if not match:
        return None
    parts = match.group(1).split(".")
    parts[-1] = str(int(parts[-1]) + 1)
    label = "v" + ".".join(parts)
    return label if len(label) <= VERSION_MAX else None


def _same_version(a, b):
    return a.lower().removeprefix("v") == b.lower().removeprefix("v")


def _check_upload_name(uploads):
    """Problem with the file names that the general file checks do not catch, or None."""
    if any("\x00" in u.filename for u in uploads):
        return ["The file name is not valid."]
    return None


def _upload(errors):
    """The one uploaded file, after the evidence file checks (type, size, not empty)."""
    uploads = [f for f in request.files.getlist("file") if original_name(f.filename)]
    if len(uploads) > 1:
        errors["file"] = ["Upload one file at a time."]
        return None
    problems = _check_upload_name(uploads) or _check_files(uploads)
    if problems:
        errors["file"] = problems
        return None
    return uploads[0]


def _deliverable(project, code, errors):
    """The deliverable with this code in the project's methodology version."""
    deliverable = (
        Deliverable.query.join(MethodologyVersion, MethodologyVersion.id == Deliverable.methodology_version_id)
        .filter(MethodologyVersion.version_label == project.methodology_version, Deliverable.code == code)
        .first()
    )
    if deliverable is None:
        errors["deliverable"] = ["Not a deliverable of this project's methodology."]
    return deliverable


# ── Storing ─────────────────────────────────────────────────────────────
def _store(upload, project_id, user_id, stored_keys):
    """Check the file for unsafe content, then store it. Returns the files row."""
    config = current_app.config
    name = original_name(upload.filename)
    checks = inspect_file(
        upload.stream, name, config["EVIDENCE_PACKAGE_MAX_FILES"], config["EVIDENCE_PACKAGE_MAX_UNPACKED_MB"]
    )
    if checks.security_status == "QUARANTINED":
        raise _Invalid({"file": [f"The file was refused: {'; '.join(checks.findings)}."]})
    key, sha256, size = save_upload(upload, project_id, "ARTIFACT")
    stored_keys.append(key)
    return File(
        project_id=project_id,
        original_name=name,
        extension=file_extension(name),
        mime_type=upload.mimetype or "application/octet-stream",
        size_bytes=size,
        sha256=sha256,
        storage_provider=STORAGE_PROVIDER,
        storage_key=key,
        repository_type="ARTIFACT",
        upload_status="AVAILABLE",
        verified_at=datetime.now(timezone.utc),
        uploaded_by=user_id,
    )


def _save(build):
    """Run build(stored_keys) and commit. Stored files are removed again when it fails."""
    stored_keys = []
    try:
        result = build(stored_keys)
        db.session.commit()
        return result
    except Exception:
        db.session.rollback()
        for key in stored_keys:
            delete_stored_file(key)
        raise


def _details(artifact):
    labels = _type_labels()
    return {**_dump_artifact(artifact, labels, _deliverables([artifact])), **artifact_details(artifact, labels)}


# ── Upload ──────────────────────────────────────────────────────────────
@artifact_uploads_bp.route("/artifacts", methods=["POST"])
@jwt_required()
@require_evidence_permission("upload")
def upload_artifact(project_id):
    """
    multipart/form-data:
      file              the artifact file (required, one file)
      name              artifact name; default the file name without its extension
      capability        workspace code, e.g. legacy-discovery. Required unless parentArtifactId
                        is given (then the parent's workspace)
      deliverable       deliverable code, e.g. system-overview (optional; for a supporting
                        file in the parent's workspace, the parent's deliverable by default)
      type              artifact type code (lookup ARTIFACT_TYPE); default the deliverable's
                        output type, else DOCUMENT (always DOCUMENT for a supporting file)
      version           version label, default 1.0 (saved as v1.0)
      parentArtifactId  for a supporting file (review notes, change log): the artifact it supports
      origin            PRACTITIONER (default) or IMPORTED (an existing output brought in)
      provenanceStatus  COMPLETE or INCOMPLETE. Default COMPLETE for practitioner work and
                        INCOMPLETE for imported files; COMPLETE for an imported file needs
                        provenanceNote
      provenanceNote    what is known about where it came from (up to 500 characters)
      description
    The artifact starts as Generated (Available for a supporting file). Returns its details, 201.
    """
    project = db.session.get(Project, project_id)
    errors = {}
    upload = _upload(errors)

    name = _form("name") or (original_name(upload.filename).rsplit(".", 1)[0] if upload else None)
    origin = _form("origin") or "PRACTITIONER"
    provenance_note = _form("provenanceNote")
    description = _form("description")
    _length(errors, "name", name, NAME_MAX)
    _length(errors, "provenanceNote", provenance_note, NOTE_MAX)
    _length(errors, "description", description, DESCRIPTION_MAX)
    _choice(errors, "origin", origin, UPLOAD_ORIGINS)
    if upload and not name:
        errors["name"] = ["Name is required."]

    provenance = _form("provenanceStatus") or ("INCOMPLETE" if origin == "IMPORTED" else "COMPLETE")
    _choice(errors, "provenanceStatus", provenance, PROVENANCE)
    if origin == "IMPORTED" and provenance == "COMPLETE" and not provenance_note:
        errors["provenanceNote"] = ["Say where the imported file came from, or leave its provenance incomplete."]

    label = _version_label(errors, _form("version") or FIRST_VERSION)

    parent = None
    parent_id = _whole_number(errors, "parentArtifactId")
    if parent_id is not None:
        parent = Artifact.query.filter_by(id=parent_id, project_id=project_id, deleted_at=None).first()
        if parent is None:
            errors["parentArtifactId"] = ["Artifact not found."]
        elif parent.parent_artifact_id:
            # Design p6: supporting files belong to a main artifact, not to another supporting file.
            errors["parentArtifactId"] = ["This is a supporting file. Attach the file to the main artifact instead."]
            parent = None

    capability = None
    code = _form("capability")
    if code:
        capability = Capability.query.filter_by(code=code, is_active=True).first()
        if capability is None:
            codes = [c.code for c in Capability.query.filter_by(is_active=True).order_by(Capability.sequence_no)]
            errors["capability"] = [f"Must be one of: {', '.join(codes)}."]
    elif parent is not None:
        capability = parent.capability
    elif "parentArtifactId" not in errors:
        errors["capability"] = ["Workspace is required."]

    deliverable = None
    code = _form("deliverable")
    if code:
        deliverable = _deliverable(project, code, errors)
        if deliverable and capability and deliverable.capability_id != capability.id:
            errors["deliverable"] = ["This deliverable belongs to another workspace."]
    elif parent is not None and parent.deliverable_id and capability and capability.id == parent.capability_id:
        deliverable = db.session.get(Deliverable, parent.deliverable_id)

    # A supporting file (review notes, change log) is not the deliverable itself.
    output_type = deliverable.output_artifact_type if deliverable and parent is None else None
    artifact_type = _form("type") or output_type or DEFAULT_TYPE
    _choice(errors, "type", artifact_type, LookupValue.active_codes(ARTIFACT_TYPE))

    if errors:
        return _error("Invalid upload", 400, errors)

    user_id = _current_user_id()
    status = "AVAILABLE" if parent else "GENERATED"

    def build(stored_keys):
        artifact = Artifact(
            project_id=project_id,
            capability_id=capability.id,
            name=name,
            artifact_type=artifact_type,
            origin=origin,
            status=status,
            current_version_label=label,
            owner_id=user_id,
            description=description,
            created_by=user_id,
            deliverable_id=deliverable.id if deliverable else None,
            parent_artifact_id=parent.id if parent else None,
            provenance_status=provenance,
            provenance_note=provenance_note,
        )
        version = ArtifactVersion(
            version_label=label,
            file=_store(upload, project_id, user_id, stored_keys),
            origin="IMPORTED" if origin == "IMPORTED" else "MANUAL_UPLOAD",
            created_by=user_id,
        )
        artifact.versions.append(version)
        artifact.status_history.append(
            ArtifactStatusHistory(to_status=status, comment="Uploaded", changed_by=user_id)
        )
        db.session.add(artifact)
        db.session.flush()
        artifact.current_version = version
        return artifact

    try:
        artifact = _save(build)
    except _Invalid as err:
        return _error("Invalid upload", 400, err.errors)
    except Exception:
        logging.exception("Artifact upload failed (project %s)", project_id)
        return _error("Upload failed. Please try again.", 500)

    logging.info("Artifact %s uploaded to project %s by user %s", artifact.id, project_id, user_id)
    return jsonify(_details(artifact)), 201


# ── New version ─────────────────────────────────────────────────────────
@artifact_uploads_bp.route("/artifacts/<int:artifact_id>/versions", methods=["POST"])
@jwt_required()
@require_evidence_permission("upload")
def upload_version(project_id, artifact_id):
    """
    multipart/form-data:
      file             the new version's file (required, one file)
      version          version label, e.g. 1.2; default the current version + 1 (v1.1 → v1.2).
                       Must not exist yet
      parentVersionId  the version this one was revised from; default the current version.
                       Must be a version of this artifact
      origin           MANUAL_UPLOAD (default), CONTROLLED_REVISION, or IMPORTED (imported
                       artifacts only)
      changeSummary    what changed (up to 500 characters)
    The new version becomes the current one and the artifact goes to In Review (Available
    for a supporting file): approval is never carried over. Earlier versions are
    not changed. Refused (409) while the artifact is Escalated: the escalation has to be
    resolved first. Returns the artifact's details, 201.
    """
    # Locked until the end of the request, so two uploads cannot both become the next version.
    artifact = (
        Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).with_for_update().first()
    )
    if artifact is None:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")
    if artifact.status == "ESCALATED":
        db.session.rollback()
        return _error(
            "This artifact is escalated. The project lead has to resolve the escalation before a new version is added.",
            409,
            code="ARTIFACT_ESCALATED",
        )

    errors = {}
    upload = _upload(errors)
    existing = ArtifactVersion.query.filter_by(artifact_id=artifact.id).all()

    origin = _form("origin") or "MANUAL_UPLOAD"
    _choice(errors, "origin", origin, VERSION_ORIGINS)
    if origin == "IMPORTED" and artifact.origin != "IMPORTED":
        errors["origin"] = ["Only an imported artifact can get an imported version."]
    change_summary = _form("changeSummary")
    _length(errors, "changeSummary", change_summary, NOTE_MAX)

    typed = _form("version")
    label = _version_label(errors, typed) if typed else _next_version(artifact.current_version_label)
    if label is None and "version" not in errors:
        errors["version"] = ["Version is required."]
    elif label and any(_same_version(v.version_label, label) for v in existing):
        errors["version"] = [f"Version {label} already exists."]

    parent = artifact.current_version
    parent_id = _whole_number(errors, "parentVersionId")
    if parent_id is not None:
        parent = next((v for v in existing if v.id == parent_id), None)
        if parent is None:
            errors["parentVersionId"] = ["Not a version of this artifact."]

    if errors:
        db.session.rollback()  # releases the lock
        return _error("Invalid upload", 400, errors)

    user_id = _current_user_id()
    status = "AVAILABLE" if artifact.parent_artifact_id else "IN_REVIEW"

    def build(stored_keys):
        version = ArtifactVersion(
            version_label=label,
            file=_store(upload, project_id, user_id, stored_keys),
            origin=origin,
            parent_version=parent,
            change_summary=change_summary,
            created_by=user_id,
        )
        artifact.versions.append(version)
        db.session.flush()
        old_status = artifact.status
        artifact.current_version = version
        artifact.current_version_label = label
        artifact.status = status
        artifact.status_history.append(
            ArtifactStatusHistory(
                from_status=old_status, to_status=status, comment=f"New version {label}", changed_by=user_id
            )
        )
        return version

    try:
        _save(build)
    except _Invalid as err:
        return _error("Invalid upload", 400, err.errors)
    except Exception:
        logging.exception("Artifact version upload failed (artifact %s)", artifact_id)
        return _error("Upload failed. Please try again.", 500)

    logging.info("Artifact %s: version %s uploaded by user %s", artifact.id, label, user_id)
    return jsonify(_details(artifact)), 201


# ── Download ────────────────────────────────────────────────────────────
@artifact_uploads_bp.route("/artifacts/<int:artifact_id>/download", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def download_artifact(project_id, artifact_id):
    """?versionId=<id> picks a version; default the current one. Client viewers get only a
    certified version (403 CERTIFIED_ONLY otherwise), as its frozen certified copy."""
    artifact = Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).first()
    if artifact is None:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")

    version = artifact.current_version
    raw = request.args.get("versionId")
    if raw:
        version_id = int(raw) if raw.isdigit() else None
        version = ArtifactVersion.query.filter_by(id=version_id, artifact_id=artifact.id).first() if version_id else None
        if version is None:
            return _error("Version not found", 404, code="VERSION_NOT_FOUND")

    stored = version.file if version else None
    if version is not None and not has_permission(project_id, "download_artifact"):
        certified = CertifiedItem.query.filter(
            CertifiedItem.artifact_version_id == version.id,
            CertifiedItem.status.in_(CERTIFIED_USABLE),
        ).first()
        if certified is None:
            return _error("Client viewers can download certified versions only.", 403, code="CERTIFIED_ONLY")
        stored = certified.snapshot_file or stored
    if stored is None or stored.upload_status != "AVAILABLE":
        return _error("The file is not available", 404, code="FILE_NOT_AVAILABLE")
    if stored.storage_provider != STORAGE_PROVIDER:
        return _error("Downloads from remote storage are not supported yet", 501)
    path = resolve_stored_file(stored.storage_key)
    if not path:
        logging.error("Stored file missing for artifact %s (file %s)", artifact.id, stored.id)
        return _error("The file is not available", 404, code="FILE_NOT_AVAILABLE")

    return send_file(
        path,
        mimetype=stored.mime_type or "application/octet-stream",
        as_attachment=True,
        download_name=stored.original_name,
    )

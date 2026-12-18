# Evidence APIs. All routes need a valid access token (Authorization: Bearer …).
#
#   GET    /api/projects/:projectId/evidence                 list (search, filters, date range, paging, sort)
#   POST   /api/projects/:projectId/evidence                 upload files or a ZIP, or a new version (multipart/form-data)
#   GET    /api/projects/:projectId/evidence/:id             one version, with all versions of the item
#   GET    /api/projects/:projectId/evidence/:id/manifest    the files inside a ZIP package
#   GET    /api/projects/:projectId/evidence/:id/download    download the stored original
#   DELETE /api/projects/:projectId/evidence/:id             soft delete – row and file are kept unchanged
#   GET    /api/projects/:projectId/evidence/permissions     what the signed-in user may do
#
# Who may call what: evidence_permissions.py. Error codes: evidence_errors.py.
#
# Storage (Database Design v2): an upload is a `files` row (the stored file) plus an
# `evidence_items` row (the evidence record), tagged with its workspace in
# `evidence_capabilities`. Type, source, classification and status are codes
# (SOURCE_CODE, CLIENT, …); responses also carry the label to show.
# Soft-deleted evidence is hidden from the list and cannot be downloaded or deleted again.
#
# Upload never authorizes use (S3-10): everything is saved as Pending Review (IN_REVIEW).
# A new version is a new row; the earlier version keeps its status until the new one is
# approved. The list shows the newest version of each item. Every version shows the same
# EV ID - see evidence_versions.py. Security checks and the ZIP file list: evidence_inspection.py.

import logging
from datetime import date, datetime, time, timedelta, timezone

from flask import Blueprint, current_app, jsonify, request, send_file
from flask_jwt_extended import get_jwt_identity, jwt_required
from marshmallow import ValidationError
from sqlalchemy.orm import joinedload, selectinload
from werkzeug.exceptions import RequestEntityTooLarge

from extensions import db
from app.core.models import Capability, Project
from app.repositories.constants import NEW_EVIDENCE_STATUS, STORAGE_PROVIDER
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_inspection import inspect_file
from app.repositories.evidence_permissions import evidence_permissions, require_evidence_permission
from app.repositories.evidence_versions import (
    display_ids,
    item_versions,
    latest_version_ids,
    lock_items,
    version_chain,
)
from app.repositories.models import (
    CLASSIFICATION,
    EVIDENCE_SOURCE,
    EVIDENCE_TYPE,
    EvidenceBaseline,
    EvidenceBaselineItem,
    EvidenceItem,
    EvidencePackageFile,
    File,
    LookupValue,
    evidence_capabilities,
)
from app.repositories.schemas import EvidenceSchema, EvidenceUploadSchema, PackageFileSchema
from app.repositories.storage import (
    delete_stored_file,
    file_extension,
    file_size,
    original_name,
    resolve_stored_file,
    save_upload,
)

evidence_bp = Blueprint("evidence", __name__)

upload_schema = EvidenceUploadSchema()

DEFAULT_PAGE_SIZE = 10      # rows per page in the mockup
MAX_PAGE_SIZE = 100

# ?sort= value → column. Keys match the frontend column keys (config/repositories.js).
SORT_COLUMNS = {
    "name": EvidenceItem.name,
    "category": EvidenceItem.evidence_type,
    "type": EvidenceItem.evidence_type,
    "source": EvidenceItem.source,
    "dateAdded": EvidenceItem.created_at,
    "status": EvidenceItem.status,
    "classification": EvidenceItem.classification,
    "version": EvidenceItem.version_label,
}
DEFAULT_SORT = "dateAdded"
DISPLAY_ID_SORT = "displayId"         # sorts on the number of the item's first version
DEFAULT_CLASSIFICATION = "CONFIDENTIAL"


def _current_user_id():
    return int(get_jwt_identity())


def _positive_int(name, default, maximum=None):
    raw = request.args.get(name)
    if raw in (None, ""):
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ValidationError({name: ["Must be a whole number."]})
    if value < 1 or (maximum and value > maximum):
        limit = f" between 1 and {maximum}" if maximum else " of 1 or more"
        raise ValidationError({name: [f"Must be a number{limit}."]})
    return value


def _iso_date(name):
    raw = request.args.get(name)
    if raw in (None, ""):
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ValidationError({name: ["Must be a date as YYYY-MM-DD."]})


def _start_of_day(day):
    return datetime.combine(day, time.min, tzinfo=timezone.utc)


def _dump_evidence(project_id, items):
    """Rows for one or more evidence items of a project, as a list."""
    labels = LookupValue.labels(EVIDENCE_TYPE, EVIDENCE_SOURCE, CLASSIFICATION)
    ids = display_ids(project_id, [item.id for item in items])
    return EvidenceSchema(many=True, labels=labels, has_file=_has_stored_file, display_ids=ids).dump(items)


def _has_stored_file(file):
    if file.upload_status != "AVAILABLE":
        return False
    if file.storage_provider != STORAGE_PROVIDER:
        return True  # remote storage: trust the row
    return resolve_stored_file(file.storage_key) is not None


def _project_exists(project_id):
    return db.session.get(Project, project_id) is not None


def _active_evidence(project_id, evidence_id):
    return (
        EvidenceItem.query.options(joinedload(EvidenceItem.file))
        .filter_by(id=evidence_id, project_id=project_id, deleted_at=None)
        .first()
    )


@evidence_bp.errorhandler(RequestEntityTooLarge)
def _too_large(_err):
    return _error(f"The upload is larger than {current_app.config['EVIDENCE_MAX_BATCH_MB']} MB in total.", 413)


# ── Permissions ─────────────────────────────────────────────────────────
@evidence_bp.route("/permissions", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def get_permissions(project_id):
    """{ can_upload, can_review, can_authorize_baseline, can_download_original,
    can_edit_baseline_draft, can_delete }, each true or false, so the screens can hide buttons.
    The other APIs check the same rules themselves."""
    return jsonify(evidence_permissions(project_id)), 200


# ── List ────────────────────────────────────────────────────────────────
@evidence_bp.route("", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def list_evidence(project_id):
    """
    Query parameters (all optional):
      search      text in the name or the evidence ID, e.g. EV-001 (case-insensitive)
      category    evidence category code, e.g. SOURCE_CODE (`type` does the same)
      source      source code, e.g. CLIENT
      capability  workspace code, e.g. legacy-discovery (workspace Evidence tab)
      status      intake status code, e.g. VALIDATED
      versions    latest (default) – the newest version of each item; all – every version
      dateFrom    YYYY-MM-DD, inclusive (Date Added)
      dateTo      YYYY-MM-DD, inclusive
      page        1-based, default 1
      pageSize    default 10, max 100
      sort        displayId | name | category | source | dateAdded | status |
                  classification | version (default dateAdded)
      direction   asc | desc (default desc for dateAdded, asc otherwise)
    """
    try:
        page = _positive_int("page", 1)
        page_size = _positive_int("pageSize", DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
        date_from = _iso_date("dateFrom")
        date_to = _iso_date("dateTo")
        if date_from and date_to and date_from > date_to:
            raise ValidationError({"dateFrom": ["Must be on or before dateTo."]})

        sort = request.args.get("sort") or DEFAULT_SORT
        if sort != DISPLAY_ID_SORT and sort not in SORT_COLUMNS:
            raise ValidationError({"sort": [f"Must be one of: {DISPLAY_ID_SORT}, {', '.join(SORT_COLUMNS)}."]})
        direction = (request.args.get("direction") or ("desc" if sort == "dateAdded" else "asc")).lower()
        if direction not in ("asc", "desc"):
            raise ValidationError({"direction": ["Must be asc or desc."]})
        versions = request.args.get("versions") or "latest"
        if versions not in ("latest", "all"):
            raise ValidationError({"versions": ["Must be latest or all."]})
    except ValidationError as err:
        return _error("Invalid query parameters", 400, err.messages)

    # The chain gives every version the ID of the item's first version.
    chain = version_chain(project_id)
    query = EvidenceItem.query.join(chain, chain.c.id == EvidenceItem.id).filter(EvidenceItem.deleted_at.is_(None))
    if versions == "latest":
        query = query.filter(EvidenceItem.id.in_(latest_version_ids(project_id)))

    search = (request.args.get("search") or "").strip()
    if search:
        # autoescape: "%" and "_" typed by the user are matched literally, not as wildcards.
        query = query.filter(
            db.or_(
                EvidenceItem.name.icontains(search, autoescape=True),
                chain.c.display_id.icontains(search, autoescape=True),
            )
        )
    for param, column in (
        ("category", EvidenceItem.evidence_type),
        ("type", EvidenceItem.evidence_type),
        ("source", EvidenceItem.source),
        ("status", EvidenceItem.status),
    ):
        value = request.args.get(param)
        if value:
            query = query.filter(column == value)
    capability = request.args.get("capability")
    if capability:
        tagged = (
            db.session.query(evidence_capabilities.c.evidence_id)
            .join(Capability, Capability.id == evidence_capabilities.c.capability_id)
            .filter(Capability.code == capability)
        )
        query = query.filter(EvidenceItem.id.in_(tagged))
    if date_from:
        query = query.filter(EvidenceItem.created_at >= _start_of_day(date_from))
    if date_to:
        query = query.filter(EvidenceItem.created_at < _start_of_day(date_to + timedelta(days=1)))

    column = chain.c.root_no if sort == DISPLAY_ID_SORT else SORT_COLUMNS[sort]
    order = column.desc() if direction == "desc" else column.asc()
    # Tie-break on id so paging is stable when many rows share a value.
    tie = EvidenceItem.id.desc() if direction == "desc" else EvidenceItem.id.asc()

    total = query.count()
    items = (
        query.options(
            joinedload(EvidenceItem.file),
            joinedload(EvidenceItem.uploader),
            selectinload(EvidenceItem.capabilities),
        )
        .order_by(order, tie)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return jsonify({
        "data": _dump_evidence(project_id, items),
        "pagination": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": (total + page_size - 1) // page_size,
        },
    }), 200


# ── Upload ──────────────────────────────────────────────────────────────
def _check_files(uploads):
    """Problem with the uploaded files, or None. Names the file when there are several."""
    config = current_app.config
    allowed, max_mb = config["EVIDENCE_ALLOWED_EXTENSIONS"], config["EVIDENCE_MAX_FILE_MB"]
    if not uploads:
        return ["A file is required."]
    if len(uploads) > config["EVIDENCE_MAX_BATCH_FILES"]:
        return [f"Upload at most {config['EVIDENCE_MAX_BATCH_FILES']} files at a time."]

    problems = []
    for upload in uploads:
        name = original_name(upload.filename)
        size = file_size(upload)
        if len(name) > 255:
            problem = "File name must be 255 characters or fewer."
        elif file_extension(name) not in allowed:
            problem = f"File type not allowed. Allowed: {', '.join(sorted(allowed))}."
        elif size == 0:
            problem = "File is empty."
        elif size > max_mb * 1024 * 1024:
            problem = f"File is larger than {max_mb} MB."
        else:
            continue
        problems.append(f"{name[:100]}: {problem}" if len(uploads) > 1 else problem)
    return problems or None


def _same_version(a, b):
    # "v1.1" and "1.1" are the same version.
    return a.strip().lower().removeprefix("v") == b.strip().lower().removeprefix("v")


def _new_evidence(project_id, user_id, upload, name, metadata, previous, stored_keys):
    """Store one file and build its evidence row. Adds the storage key to stored_keys as
    soon as the file is on disk, so the caller can clean up."""
    config = current_app.config
    file_name = original_name(upload.filename)
    key, sha256, size = save_upload(upload, project_id, "EVIDENCE")
    stored_keys.append(key)
    checks = inspect_file(
        upload.stream, file_name, config["EVIDENCE_PACKAGE_MAX_FILES"], config["EVIDENCE_PACKAGE_MAX_UNPACKED_MB"]
    )

    def value(field, attribute, default=None):
        # What was sent; else the previous version's value; else the default.
        if metadata[field] is not None:
            return metadata[field]
        return getattr(previous, attribute) if previous else default

    evidence = EvidenceItem(
        project_id=project_id,
        file=File(
            project_id=project_id,
            original_name=file_name,
            extension=file_extension(file_name),
            mime_type=upload.mimetype or "application/octet-stream",
            size_bytes=size,
            sha256=sha256,
            storage_provider=STORAGE_PROVIDER,
            storage_key=key,
            repository_type="EVIDENCE",
            upload_status="AVAILABLE",
            verified_at=datetime.now(timezone.utc),
            uploaded_by=user_id,
        ),
        name=name,
        evidence_type=value("category", "evidence_type"),
        source=value("source", "source"),
        provenance=value("provenance", "provenance"),
        classification=value("classification", "classification", DEFAULT_CLASSIFICATION),
        version_label=metadata["version"],
        status=NEW_EVIDENCE_STATUS,
        description=value("description", "description"),
        limitations=value("limitations", "limitations"),
        security_status=checks.security_status,
        ingestion_status=checks.ingestion_status,
        supersedes_id=previous.id if previous else None,
        uploaded_by=user_id,
        package_files=[EvidencePackageFile(**row) for row in checks.files],
    )
    if checks.findings or checks.messages:
        evidence.metadata_ = {"processing": {"findings": checks.findings, "messages": checks.messages}}
    if metadata["capability"]:
        evidence.capabilities.append(Capability.query.filter_by(code=metadata["capability"]).one())
    elif previous:
        evidence.capabilities.extend(previous.capabilities)
    return evidence


@evidence_bp.route("", methods=["POST"])
@jwt_required()
@require_evidence_permission("upload")
def upload_evidence(project_id):
    """
    multipart/form-data:
      file            the evidence file; repeat the field to upload several files at once
      version         version label (required), e.g. 1.1
      category        category code (lookup EVIDENCE_TYPE), e.g. SOURCE_CODE. Required
      source          source code (lookup EVIDENCE_SOURCE), e.g. CLIENT. Required
      name            evidence name; default the file name. With several files each item is
                      named "<name> - <file name>"
      provenance      source / provenance in words, e.g. "S2Tech - synthetic test system"
      limitations     known limitations
      description, classification (default CONFIDENTIAL), capability (workspace code)
      parentId        evidence id: the file is a new version of that item. One file only.
                      Fields left out, category and source included, are taken from the
                      previous version
    Always saved as Pending Review (IN_REVIEW): uploading does not authorize use. A ZIP keeps
    its original archive; its files are listed in evidence_package_files. An unsafe file is
    saved as QUARANTINED, and what could not be read is reported - both still return 201.
    Returns the stored item, or { data: [items] } for several files. Several files are
    stored together or not at all.
    """
    # One request may carry several files, so it can be larger than the app-wide limit.
    request.max_content_length = (current_app.config["EVIDENCE_MAX_BATCH_MB"] + 1) * 1024 * 1024
    uploads = [f for f in request.files.getlist("file") if original_name(f.filename)]

    try:
        metadata, errors = upload_schema.load(request.form.to_dict()), {}
    except ValidationError as err:
        metadata, errors = None, dict(err.messages)

    file_errors = _check_files(uploads)
    if file_errors:
        errors["file"] = file_errors

    previous = None
    if metadata and metadata["parentId"] is not None:
        if len(uploads) > 1:
            errors["file"] = ["Upload one file for a new version."]
        previous = _active_evidence(project_id, metadata["parentId"])
        if not previous:
            errors["parentId"] = ["Evidence not found."]
        elif not errors:
            # Always continue from the newest version, whichever one the user had open.
            lock_items(project_id, [previous.id])
            versions = item_versions(previous)
            previous = versions[0]
            if any(_same_version(v.version_label, metadata["version"]) for v in versions):
                errors["version"] = [f"Version {metadata['version']} already exists."]

    names = []
    if metadata and not errors:
        for upload in uploads:
            file_name = original_name(upload.filename)
            if metadata["name"] and len(uploads) > 1:
                names.append(f"{metadata['name']} - {file_name}")
            else:
                names.append(metadata["name"] or (previous.name if previous else file_name))
        if any(len(name) > 255 for name in names):
            errors["name"] = ["The evidence name together with the file name must be 255 characters or fewer."]

    if errors:
        db.session.rollback()  # releases the version lock
        return _error("Invalid upload", 400, errors)

    user_id = _current_user_id()
    stored_keys, items = [], []
    try:
        for upload, name in zip(uploads, names):
            evidence = _new_evidence(project_id, user_id, upload, name, metadata, previous, stored_keys)
            db.session.add(evidence)
            db.session.flush()  # one at a time: EV numbers follow the order of the files
            items.append(evidence)
        db.session.commit()
    except Exception:
        db.session.rollback()
        for key in stored_keys:
            delete_stored_file(key)  # don't leave orphan files behind
        logging.exception("Evidence upload failed (project %s)", project_id)
        return _error("Upload failed. Please try again.", 500)

    for evidence in items:
        logging.info(
            "Evidence %s uploaded to project %s by user %s (security %s, ingestion %s)",
            evidence.id, project_id, user_id, evidence.security_status, evidence.ingestion_status,
        )
    rows = _dump_evidence(project_id, items)
    return jsonify(rows[0] if len(rows) == 1 else {"data": rows}), 201


# ── Details and package contents ────────────────────────────────────────
@evidence_bp.route("/<int:evidence_id>", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def get_evidence(project_id, evidence_id):
    """One version of an evidence item, plus:
      versions   every version of the item, newest first; isCurrent = the newest
      package    { total, byStatus: { EXTRACTED: 10, … }, excluded } – null when it is not a ZIP
    """
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404, code="EVIDENCE_NOT_FOUND")

    versions = item_versions(evidence)
    rows = _dump_evidence(project_id, versions)
    body = next(row for row in rows if row["id"] == evidence.id)
    fields = ("id", "version", "status", "statusLabel", "fileName", "uploadedByName", "createdAt")
    body["versions"] = [
        {**{field: row[field] for field in fields}, "isCurrent": index == 0} for index, row in enumerate(rows)
    ]

    counts = dict(
        db.session.query(EvidencePackageFile.extraction_status, db.func.count())
        .filter_by(evidence_item_id=evidence.id)
        .group_by(EvidencePackageFile.extraction_status)
        .all()
    )
    body["package"] = None
    if evidence.file.extension == "zip":
        body["package"] = {
            "total": sum(counts.values()),
            "byStatus": counts,
            "excluded": EvidencePackageFile.query.filter_by(evidence_item_id=evidence.id, is_excluded=True).count(),
        }
    return jsonify(body), 200


@evidence_bp.route("/<int:evidence_id>/manifest", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def get_manifest(project_id, evidence_id):
    """The files inside a ZIP package, by path: { evidenceId, displayId, version, fileName, files }.
    files is empty when the evidence is not a ZIP or the ZIP could not be read."""
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404, code="EVIDENCE_NOT_FOUND")
    return jsonify({
        "evidenceId": evidence.id,
        "displayId": display_ids(project_id, [evidence.id])[evidence.id],
        "version": evidence.version_label,
        "fileName": evidence.file.original_name,
        "files": PackageFileSchema(many=True).dump(evidence.package_files),
    }), 200


# ── Download ────────────────────────────────────────────────────────────
@evidence_bp.route("/<int:evidence_id>/download", methods=["GET"])
@jwt_required()
@require_evidence_permission("download_original")
def download_evidence(project_id, evidence_id):
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404, code="EVIDENCE_NOT_FOUND")

    if evidence.security_status == "QUARANTINED":
        return _error("This file is quarantined and cannot be downloaded", 409, code="EVIDENCE_QUARANTINED")

    stored = evidence.file
    if stored.upload_status != "AVAILABLE":
        return _error("The file is not available", 404)
    if stored.storage_provider != STORAGE_PROVIDER:
        return _error("Downloads from remote storage are not supported yet", 501)

    path = resolve_stored_file(stored.storage_key)
    if not path:
        logging.error("Stored file missing for evidence %s (file %s)", evidence.id, stored.id)
        return _error("Stored file not found", 404)

    return send_file(
        path,
        mimetype=stored.mime_type or "application/octet-stream",
        as_attachment=True,
        download_name=stored.original_name,
    )


# ── Delete (soft) ───────────────────────────────────────────────────────
@evidence_bp.route("/<int:evidence_id>", methods=["DELETE"])
@jwt_required()
@require_evidence_permission("delete")
def delete_evidence(project_id, evidence_id):
    """409 when the version is in an authorized baseline: baselines never change, so their
    evidence has to stay available."""
    # Locked, so that a baseline with this evidence cannot be authorized at the same moment.
    lock_items(project_id, [evidence_id])
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404, code="EVIDENCE_NOT_FOUND")

    baselines = (
        EvidenceBaseline.query.join(EvidenceBaselineItem, EvidenceBaselineItem.baseline_id == EvidenceBaseline.id)
        .filter(EvidenceBaselineItem.evidence_item_id == evidence.id, EvidenceBaseline.status != "DRAFT")
        .order_by(EvidenceBaseline.baseline_no)
        .all()
    )
    if baselines:
        labels = ", ".join(baseline.version_label for baseline in baselines)
        return _error(
            f"This evidence is in authorized baseline {labels} and cannot be deleted.", 409, code="EVIDENCE_IN_BASELINE"
        )

    # Only the evidence record is marked deleted. The stored file, its `files` row and
    # any artifact / certified-item traceability links stay exactly as they were.
    evidence.deleted_at = datetime.now(timezone.utc)
    evidence.deleted_by = _current_user_id()
    db.session.commit()

    logging.info("Evidence %s soft-deleted in project %s", evidence.id, project_id)
    return jsonify({"message": "Evidence deleted", "id": evidence.id}), 200

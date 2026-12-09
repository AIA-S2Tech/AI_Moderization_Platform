# Evidence APIs. All routes need a valid access token (Authorization: Bearer …).
#
#   GET    /api/projects/:projectId/evidence                 list (search, filters, date range, paging, sort)
#   POST   /api/projects/:projectId/evidence                 upload one file + metadata (multipart/form-data)
#   GET    /api/projects/:projectId/evidence/:id/download    download the stored original
#   DELETE /api/projects/:projectId/evidence/:id             soft delete – row and file are kept unchanged
#
# Storage (Database Design v2): an upload is a `files` row (the stored file) plus an
# `evidence_items` row (the evidence record), tagged with its workspace in
# `evidence_capabilities`. Type, source, classification and status are codes
# (SOURCE_CODE, CLIENT, …); responses also carry the label to show.
# Soft-deleted evidence is hidden from the list and cannot be downloaded or deleted again.

import logging
from datetime import date, datetime, time, timedelta, timezone

from flask import Blueprint, current_app, jsonify, request, send_file
from flask_jwt_extended import get_jwt_identity, jwt_required
from marshmallow import ValidationError
from sqlalchemy import or_
from sqlalchemy.orm import joinedload, selectinload
from werkzeug.exceptions import RequestEntityTooLarge

from extensions import db
from app.core.models import Capability, Project
from app.repositories.constants import NEW_EVIDENCE_STATUS, STORAGE_PROVIDER
from app.repositories.models import (
    CLASSIFICATION,
    EVIDENCE_SOURCE,
    EVIDENCE_TYPE,
    EvidenceItem,
    File,
    LookupValue,
    evidence_capabilities,
)
from app.repositories.schemas import EvidenceSchema, EvidenceUploadSchema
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
    "type": EvidenceItem.evidence_type,
    "source": EvidenceItem.source,
    "dateAdded": EvidenceItem.created_at,
    "status": EvidenceItem.status,
    "classification": EvidenceItem.classification,
    "version": EvidenceItem.version_label,
}
DEFAULT_SORT = "dateAdded"


def _error(message, status, details=None):
    body = {"error": message}
    if details:
        body["details"] = details
    return jsonify(body), status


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


def _evidence_schema(many=False):
    labels = LookupValue.labels(EVIDENCE_TYPE, EVIDENCE_SOURCE, CLASSIFICATION)
    return EvidenceSchema(many=many, labels=labels, has_file=_has_stored_file)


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
    return _error(f"File is larger than {current_app.config['EVIDENCE_MAX_FILE_MB']} MB.", 413)


# ── List ────────────────────────────────────────────────────────────────
@evidence_bp.route("", methods=["GET"])
@jwt_required()
def list_evidence(project_id):
    """
    Query parameters (all optional):
      search      text in the name, or the type / source label (case-insensitive)
      type        evidence type code, e.g. SOURCE_CODE
      source      source code, e.g. CLIENT
      capability  workspace code, e.g. legacy-discovery (workspace Evidence tab)
      status      status code, e.g. VALIDATED
      dateFrom    YYYY-MM-DD, inclusive (Date Added)
      dateTo      YYYY-MM-DD, inclusive
      page        1-based, default 1
      pageSize    default 10, max 100
      sort        name | type | source | dateAdded | status | classification | version
                  (default dateAdded)
      direction   asc | desc (default desc for dateAdded, asc otherwise)
    """
    if not _project_exists(project_id):
        return _error("Project not found", 404)

    try:
        page = _positive_int("page", 1)
        page_size = _positive_int("pageSize", DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
        date_from = _iso_date("dateFrom")
        date_to = _iso_date("dateTo")
        if date_from and date_to and date_from > date_to:
            raise ValidationError({"dateFrom": ["Must be on or before dateTo."]})

        sort = request.args.get("sort") or DEFAULT_SORT
        if sort not in SORT_COLUMNS:
            raise ValidationError({"sort": [f"Must be one of: {', '.join(SORT_COLUMNS)}."]})
        direction = (request.args.get("direction") or ("desc" if sort == "dateAdded" else "asc")).lower()
        if direction not in ("asc", "desc"):
            raise ValidationError({"direction": ["Must be asc or desc."]})
    except ValidationError as err:
        return _error("Invalid query parameters", 400, err.messages)

    query = EvidenceItem.query.filter_by(project_id=project_id, deleted_at=None)

    search = (request.args.get("search") or "").strip()
    if search:
        # Type and source are codes; match the search against their labels too, each
        # column only against its own lookup list.
        # autoescape: "%" and "_" typed by the user are matched literally, not as wildcards.
        def label_codes(category):
            return db.session.query(LookupValue.code).filter(
                LookupValue.category == category,
                LookupValue.label.icontains(search, autoescape=True),
            )

        query = query.filter(
            or_(
                EvidenceItem.name.icontains(search, autoescape=True),
                EvidenceItem.evidence_type.in_(label_codes(EVIDENCE_TYPE)),
                EvidenceItem.source.in_(label_codes(EVIDENCE_SOURCE)),
            )
        )
    for param, column in (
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

    column = SORT_COLUMNS[sort]
    order = column.desc() if direction == "desc" else column.asc()
    # Tie-break on id so paging is stable when many rows share a value.
    tie = EvidenceItem.id.desc() if direction == "desc" else EvidenceItem.id.asc()

    total = query.count()
    items = (
        query.options(joinedload(EvidenceItem.file), selectinload(EvidenceItem.capabilities))
        .order_by(order, tie)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return jsonify({
        "data": _evidence_schema(many=True).dump(items),
        "pagination": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": (total + page_size - 1) // page_size,
        },
    }), 200


# ── Upload ──────────────────────────────────────────────────────────────
@evidence_bp.route("", methods=["POST"])
@jwt_required()
def upload_evidence(project_id):
    """
    multipart/form-data:
      file            the evidence file (one per request)
      type            evidence type code (lookup EVIDENCE_TYPE), e.g. SOURCE_CODE
      source          source code (lookup EVIDENCE_SOURCE), e.g. CLIENT
      classification  classification code (lookup CLASSIFICATION), e.g. CONFIDENTIAL
      version         version label, e.g. v1.0
      capability      workspace code, e.g. legacy-discovery
      description     optional
    Creates the `files` row first, then the `evidence_items` row (status IN_REVIEW)
    tagged with the workspace.
    """
    if not _project_exists(project_id):
        return _error("Project not found", 404)

    upload = request.files.get("file")
    try:
        metadata = upload_schema.load(request.form.to_dict())
    except ValidationError as err:
        metadata, errors = None, dict(err.messages)
    else:
        errors = {}

    name = original_name(upload.filename) if upload else ""
    if not upload or not name:
        errors["file"] = ["A file is required."]
    else:
        allowed = current_app.config["EVIDENCE_ALLOWED_EXTENSIONS"]
        max_mb = current_app.config["EVIDENCE_MAX_FILE_MB"]
        size = file_size(upload)
        if len(name) > 255:
            errors["file"] = ["File name must be 255 characters or fewer."]
        elif file_extension(name) not in allowed:
            errors["file"] = [f"File type not allowed. Allowed: {', '.join(sorted(allowed))}."]
        elif size == 0:
            errors["file"] = ["File is empty."]
        elif size > max_mb * 1024 * 1024:
            errors["file"] = [f"File is larger than {max_mb} MB."]

    if errors:
        return _error("Invalid upload", 400, errors)

    user_id = _current_user_id()
    try:
        key, sha256, size = save_upload(upload, project_id, "EVIDENCE")
    except OSError:
        logging.exception("Saving the evidence file failed (project %s)", project_id)
        return _error("Upload failed. Please try again.", 500)
    try:
        now = datetime.now(timezone.utc)
        stored = File(
            project_id=project_id,
            original_name=name,
            extension=file_extension(name),
            mime_type=upload.mimetype or "application/octet-stream",
            size_bytes=size,
            sha256=sha256,
            storage_provider=STORAGE_PROVIDER,
            storage_key=key,
            repository_type="EVIDENCE",
            upload_status="AVAILABLE",
            verified_at=now,
            uploaded_by=user_id,
        )
        evidence = EvidenceItem(
            project_id=project_id,
            file=stored,
            name=name,
            evidence_type=metadata["type"],
            source=metadata["source"],
            classification=metadata["classification"],
            version_label=metadata["version"],
            status=NEW_EVIDENCE_STATUS,
            description=metadata["description"],
            uploaded_by=user_id,
        )
        evidence.capabilities.append(Capability.query.filter_by(code=metadata["capability"]).one())
        db.session.add(evidence)
        db.session.commit()
    except Exception:
        db.session.rollback()
        delete_stored_file(key)  # don't leave an orphan file behind
        logging.exception("Evidence upload failed (project %s)", project_id)
        return _error("Upload failed. Please try again.", 500)

    logging.info("Evidence %s uploaded to project %s by user %s", evidence.id, project_id, user_id)
    return jsonify(_evidence_schema().dump(evidence)), 201


# ── Download ────────────────────────────────────────────────────────────
@evidence_bp.route("/<int:evidence_id>/download", methods=["GET"])
@jwt_required()
def download_evidence(project_id, evidence_id):
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404)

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
def delete_evidence(project_id, evidence_id):
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404)

    # Only the evidence record is marked deleted. The stored file, its `files` row and
    # any artifact / certified-item traceability links stay exactly as they were.
    evidence.deleted_at = datetime.now(timezone.utc)
    evidence.deleted_by = _current_user_id()
    db.session.commit()

    logging.info("Evidence %s soft-deleted in project %s", evidence.id, project_id)
    return jsonify({"message": "Evidence deleted", "id": evidence.id}), 200

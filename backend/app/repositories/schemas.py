# Request / response schemas for the repository APIs.
# Response keys are camelCase for the frontend. Code columns (type, source,
# classification, status) are returned as codes plus a *Label for display; the labels
# come from lookup_values, passed to EvidenceSchema(labels=…) as {category: {code: label}}.

from datetime import timezone

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema

from app.core.models import Capability
from app.projects.schemas import user_display_name
from app.repositories.models import (
    CLASSIFICATION,
    EVIDENCE_SOURCE,
    EVIDENCE_TYPE,
    LookupValue,
)
from app.repositories.status_maps import (
    EVIDENCE_INGESTION_LABELS,
    EVIDENCE_SECURITY_LABELS,
    EVIDENCE_STATUS_LABELS,
    PACKAGE_FILE_STATUS_LABELS,
)


def processing_notes(evidence):
    """What the upload checks found, kept in evidence_items.metadata under "processing"."""
    notes = (evidence.metadata_ or {}).get("processing") or {}
    return {"findings": notes.get("findings", []), "messages": notes.get("messages", [])}


class EvidenceUploadSchema(Schema):
    """Metadata sent with POST /evidence (multipart form fields, besides `file`).
    Codes, e.g. category=SOURCE_CODE, source=CLIENT, classification=CONFIDENTIAL,
    capability=legacy-discovery. Fields left out are None; the upload route fills in the
    defaults, or the previous version's values for a new version."""

    name = fields.String(load_default=None, validate=validate.Length(max=255))
    category = fields.String(load_default=None)                    # `type` is accepted too (screens before S3-21)
    source = fields.String(load_default=None)
    provenance = fields.String(load_default=None, validate=validate.Length(max=300))
    classification = fields.String(load_default=None)
    version = fields.String(required=True, validate=validate.Length(min=1, max=20))
    capability = fields.String(load_default=None)
    description = fields.String(load_default=None, validate=validate.Length(max=2000))
    limitations = fields.String(load_default=None, validate=validate.Length(max=2000))
    parentId = fields.Integer(load_default=None)                   # new version of this evidence item

    @pre_load
    def _strip(self, data, **_kwargs):
        # Trim spaces first, so " v1.0 " is stored as "v1.0" and an empty field counts as left out.
        data = {k: v.strip() if isinstance(v, str) else v for k, v in data.items()}
        if not data.get("category") and data.get("type"):
            data["category"] = data["type"]
        data.pop("type", None)
        return {k: v for k, v in data.items() if v != ""}

    # skip_on_field_errors=False: report wrong codes together with other field errors.
    @validates_schema(skip_on_field_errors=False)
    def _check_codes(self, data, **_kwargs):
        # Allowed values are the active lookup rows / workspaces in the database.
        errors = {}
        for field, category in (
            ("category", EVIDENCE_TYPE), ("source", EVIDENCE_SOURCE), ("classification", CLASSIFICATION)
        ):
            value = data.get(field)
            allowed = LookupValue.active_codes(category)
            if value is not None and value not in allowed:
                errors[field] = [f"Must be one of: {', '.join(allowed)}."]
        # A new version keeps the previous version's category and source.
        if "parentId" not in data or data["parentId"] is None:
            for field in ("category", "source"):
                if data.get(field) is None:
                    errors[field] = ["Missing data for required field."]
        capability = data.get("capability")
        if capability is not None and not Capability.query.filter_by(code=capability, is_active=True).first():
            codes = [c.code for c in Capability.query.filter_by(is_active=True).order_by(Capability.sequence_no)]
            errors["capability"] = [f"Must be one of: {', '.join(codes)}."]
        if errors:
            raise ValidationError(errors)


class EvidenceSchema(Schema):
    id = fields.Integer()
    projectId = fields.Integer(attribute="project_id")
    displayId = fields.Method("_display_id")                       # EV-001, the same for every version
    name = fields.String()
    description = fields.String()
    category = fields.String(attribute="evidence_type")
    categoryLabel = fields.Method("_type_label")
    # Same values as category; the screens before S3-21 read these names.
    type = fields.String(attribute="evidence_type", dump_only=True)
    typeLabel = fields.Method("_type_label")
    source = fields.String()
    sourceLabel = fields.Method("_source_label")
    classification = fields.String()
    classificationLabel = fields.Method("_classification_label")
    version = fields.String(attribute="version_label")
    status = fields.String()
    statusLabel = fields.Function(lambda e: EVIDENCE_STATUS_LABELS.get(e.status, e.status))
    provenance = fields.String()
    limitations = fields.String()
    securityStatus = fields.String(attribute="security_status")
    securityStatusLabel = fields.Function(lambda e: EVIDENCE_SECURITY_LABELS.get(e.security_status, e.security_status))
    ingestionStatus = fields.String(attribute="ingestion_status")
    ingestionStatusLabel = fields.Function(
        lambda e: EVIDENCE_INGESTION_LABELS.get(e.ingestion_status, e.ingestion_status)
    )
    # Why the file is quarantined / what could not be processed, in plain words.
    securityFindings = fields.Function(lambda e: processing_notes(e)["findings"])
    ingestionMessages = fields.Function(lambda e: processing_notes(e)["messages"])
    revokedAt = fields.DateTime(attribute="revoked_at")            # approval withdrawn; overrides VALIDATED
    revokeReason = fields.String(attribute="revoke_reason")
    capabilities = fields.Function(lambda e: [c.code for c in e.capabilities])
    # The UTC day, the same days the list's dateFrom / dateTo filter on (whatever the
    # database server's time zone is).
    dateAdded = fields.Function(
        lambda e: e.created_at.astimezone(timezone.utc).date().isoformat() if e.created_at else None
    )
    fileId = fields.Integer(attribute="file_id")
    fileName = fields.Function(lambda e: e.file.original_name)
    fileSize = fields.Function(lambda e: e.file.size_bytes)
    mimeType = fields.Function(lambda e: e.file.mime_type)
    # False when the stored bytes are not there (e.g. seed rows) – download returns 404.
    hasFile = fields.Method("_has_file")
    uploadedBy = fields.Integer(attribute="uploaded_by")
    uploadedByName = fields.Function(lambda e: user_display_name(e.uploader) if e.uploader else None)
    createdAt = fields.DateTime(attribute="created_at")
    updatedAt = fields.DateTime(attribute="updated_at")

    def __init__(self, *args, labels=None, has_file=None, display_ids=None, **kwargs):
        """labels: LookupValue.labels(...) result; has_file: callable(File) -> bool;
        display_ids: evidence_versions.display_ids(...) result."""
        super().__init__(*args, **kwargs)
        self.labels = labels or {}
        self.has_file = has_file
        self.display_ids = display_ids or {}

    def _display_id(self, e):
        return self.display_ids.get(e.id, e.display_id)

    def _lookup(self, category, code):
        return self.labels.get(category, {}).get(code, code)

    def _type_label(self, e):
        return self._lookup(EVIDENCE_TYPE, e.evidence_type)

    def _source_label(self, e):
        return self._lookup(EVIDENCE_SOURCE, e.source)

    def _classification_label(self, e):
        return self._lookup(CLASSIFICATION, e.classification)

    def _has_file(self, e):
        return bool(self.has_file(e.file)) if self.has_file else None


class PackageFileSchema(Schema):
    """One file of a package manifest."""

    id = fields.Integer()
    path = fields.String()                                         # exactly as in the package
    sizeBytes = fields.Integer(attribute="size_bytes")
    sha256 = fields.String()
    status = fields.String(attribute="extraction_status")
    statusLabel = fields.Function(
        lambda f: PACKAGE_FILE_STATUS_LABELS.get(f.extraction_status, f.extraction_status)
    )
    reason = fields.String(attribute="failure_reason")             # why it was FAILED or SKIPPED
    isExcluded = fields.Boolean(attribute="is_excluded")
    exclusionReason = fields.String(attribute="exclusion_reason")

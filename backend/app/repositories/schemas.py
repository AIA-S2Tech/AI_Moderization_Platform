# Request / response schemas for the repository APIs.
# Response keys are camelCase for the frontend. Code columns (type, source,
# classification, status) are returned as codes plus a *Label for display; the labels
# come from lookup_values, passed to EvidenceSchema(labels=…) as {category: {code: label}}.

from datetime import timezone

from marshmallow import Schema, ValidationError, fields, pre_load, validate, validates_schema

from app.core.models import Capability
from app.repositories.models import (
    CLASSIFICATION,
    EVIDENCE_SOURCE,
    EVIDENCE_STATUS_LABELS,
    EVIDENCE_TYPE,
    LookupValue,
)


class EvidenceUploadSchema(Schema):
    """Metadata sent with POST /evidence (multipart form fields, besides `file`).
    Codes, e.g. type=SOURCE_CODE, source=CLIENT, classification=CONFIDENTIAL,
    capability=legacy-discovery."""

    type = fields.String(required=True)
    source = fields.String(required=True)
    classification = fields.String(required=True)
    version = fields.String(required=True, validate=validate.Length(min=1, max=20))
    capability = fields.String(required=True)
    description = fields.String(load_default=None, validate=validate.Length(max=2000))

    @pre_load
    def _strip(self, data, **_kwargs):
        # Trim spaces first, so "  " counts as missing and " v1.0 " is stored as "v1.0".
        data = {k: v.strip() if isinstance(v, str) else v for k, v in data.items()}
        if data.get("description") == "":
            data["description"] = None
        return data

    # skip_on_field_errors=False: report wrong codes together with other field errors.
    @validates_schema(skip_on_field_errors=False)
    def _check_codes(self, data, **_kwargs):
        # Allowed values are the active lookup rows / workspaces in the database.
        errors = {}
        for field, category in (("type", EVIDENCE_TYPE), ("source", EVIDENCE_SOURCE), ("classification", CLASSIFICATION)):
            value = data.get(field)
            allowed = LookupValue.active_codes(category)
            if value is not None and value not in allowed:
                errors[field] = [f"Must be one of: {', '.join(allowed)}."]
        capability = data.get("capability")
        if capability is not None and not Capability.query.filter_by(code=capability, is_active=True).first():
            codes = [c.code for c in Capability.query.filter_by(is_active=True).order_by(Capability.sequence_no)]
            errors["capability"] = [f"Must be one of: {', '.join(codes)}."]
        if errors:
            raise ValidationError(errors)


class EvidenceSchema(Schema):
    id = fields.Integer()
    projectId = fields.Integer(attribute="project_id")
    name = fields.String()
    description = fields.String()
    type = fields.String(attribute="evidence_type")
    typeLabel = fields.Method("_type_label")
    source = fields.String()
    sourceLabel = fields.Method("_source_label")
    classification = fields.String()
    classificationLabel = fields.Method("_classification_label")
    version = fields.String(attribute="version_label")
    status = fields.String()
    statusLabel = fields.Function(lambda e: EVIDENCE_STATUS_LABELS.get(e.status, e.status))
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
    createdAt = fields.DateTime(attribute="created_at")
    updatedAt = fields.DateTime(attribute="updated_at")

    def __init__(self, *args, labels=None, has_file=None, **kwargs):
        """labels: LookupValue.labels(...) result; has_file: callable(File) -> bool."""
        super().__init__(*args, **kwargs)
        self.labels = labels or {}
        self.has_file = has_file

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

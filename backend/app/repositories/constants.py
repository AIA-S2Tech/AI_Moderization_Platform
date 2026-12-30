# Repository API settings.
#
# Allowed evidence types, sources and classifications are NOT listed here any more:
# they are the active rows of lookup_values (categories EVIDENCE_TYPE, EVIDENCE_SOURCE,
# CLASSIFICATION), so the admin can change them without a release. Workspaces are the
# active rows of capabilities (code, e.g. legacy-discovery).
# File type / size limits live in config.py (EVIDENCE_ALLOWED_EXTENSIONS, EVIDENCE_MAX_FILE_MB),
# matching frontend/src/config/upload.js.

# New uploads start here; SME validation moves them on (the upload API does not change status).
NEW_EVIDENCE_STATUS = "IN_REVIEW"

# Stored for every upload made through the API (files.storage_provider). LOCAL = the
# developer / server disk under EVIDENCE_STORAGE_PATH; DigitalOcean Spaces comes later.
STORAGE_PROVIDER = "LOCAL"

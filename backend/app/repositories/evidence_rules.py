# When evidence may be reviewed and when it may be used (S3-16, S3-17).
# Each function returns why it is refused ("is On Hold, not Approved for Use"), or None when
# it is allowed. Callers put the evidence ID in front: "EV-004 is On Hold, …".
#
# The database enforces part of this with triggers. It does not stop an approval of a
# quarantined file, nor the authorization of a baseline whose item lost its approval
# after it was added - those checks exist only here.

from app.repositories.status_maps import EVIDENCE_STATUS_LABELS

# An intake decision can be recorded from these. Approved for Use is final for that version
# (unless revoked); rejected or superseded evidence is replaced by a new version.
REVIEWABLE_STATUSES = ("IN_REVIEW", "PENDING_SME", "ON_HOLD")


def _status_text(evidence):
    return f"is {EVIDENCE_STATUS_LABELS.get(evidence.status, evidence.status)}"


def not_reviewable_reason(evidence):
    """Why no intake decision can be recorded."""
    if evidence.status in REVIEWABLE_STATUSES:
        return None
    if evidence.status == "VALIDATED":
        return None if evidence.revoked_at else "is already Approved for Use"
    return f"{_status_text(evidence)}; upload a new version to review it again"


def not_approvable_reason(evidence):
    """Why it cannot be approved. Hold and reject stay possible."""
    if evidence.security_status == "QUARANTINED":
        return "is quarantined and cannot be approved"
    if evidence.security_status == "FAILED":
        return "failed the security check and cannot be approved"
    if evidence.ingestion_status == "FAILED":
        return "could not be read and cannot be approved; upload a new version"
    if evidence.ingestion_status == "PROCESSING":
        return "is still being processed and cannot be approved yet"
    return None


def not_eligible_reason(evidence):
    """Why it cannot be used in a baseline or a run."""
    if evidence.deleted_at is not None:
        return "was deleted"
    if evidence.security_status == "QUARANTINED":
        return "is quarantined"
    if evidence.revoked_at is not None:
        return "had its approval revoked"
    if evidence.status != "VALIDATED":
        return f"{_status_text(evidence)}, not Approved for Use"
    return None

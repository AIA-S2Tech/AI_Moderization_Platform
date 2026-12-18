# Error responses of the evidence APIs (S3-18): { error, code, details }.
#
# The APIs check the rules first and return the exact reason. The database triggers are the
# safety net: when one of them refuses a change, block_response() turns its message into a
# plain sentence with a code, so a raw database error never reaches the user.

import logging
import re

from flask import jsonify
from sqlalchemy.exc import DBAPIError

from extensions import db

RAISED_BY_TRIGGER = "P0001"  # Postgres code of RAISE EXCEPTION

REASON_REQUIRED = "A reason is required to place evidence on hold or reject it."

# Trigger message → what the API returns. The patterns name the subject because the
# messages overlap: "The package file is excluded and cannot be used", "Certified item …
# is not eligible for reuse".
_TRIGGER_BLOCKS = [
    (re.compile(pattern), message, status, code)
    for pattern, message, status, code in (
        (
            r"^Evidence \d+ (is not eligible|cannot be used)",
            "This evidence cannot be used. It must be Approved for Use, not revoked and not quarantined.",
            409,
            "EVIDENCE_NOT_ELIGIBLE",
        ),
        (
            r"^Evidence \d+ is not in baseline",
            "This evidence is not in the selected baseline.",
            409,
            "EVIDENCE_NOT_IN_BASELINE",
        ),
        (
            r"^Evidence baseline \d+ is not authorized",
            "The evidence baseline is not authorized yet.",
            409,
            "BASELINE_NOT_AUTHORIZED",
        ),
        (
            r"authorized evidence baseline cannot|^Evidence baseline \d+ is \w+ and cannot be edited",
            "An authorized baseline cannot be changed or deleted. Create a new baseline instead.",
            409,
            "BASELINE_LOCKED",
        ),
        (
            r"^The package file is excluded",
            "This file was excluded from the package and cannot be used.",
            409,
            "PACKAGE_FILE_EXCLUDED",
        ),
        (
            r"^Intake review records cannot be changed",
            "A saved intake review cannot be changed or deleted. Record a new review instead.",
            409,
            "INTAKE_RECORD_LOCKED",
        ),
        # Same answer as for an item that does not exist.
        (r"^Evidence \d+ belongs to another project", "Evidence not found", 404, "EVIDENCE_NOT_FOUND"),
    )
]


def error_response(message, status, details=None, code=None):
    """code: short fixed name of the problem for the screens, e.g. EVIDENCE_NOT_ELIGIBLE."""
    body = {"error": message}
    if code:
        body["code"] = code
    if details:
        body["details"] = details
    return jsonify(body), status


def block_response(err):
    """The response for a rule enforced by the database, or None for any other error."""
    original = getattr(err, "orig", None)
    diag = getattr(original, "diag", None)
    if getattr(diag, "constraint_name", None) == "ck_evidence_intake_reviews_reason":
        return error_response(REASON_REQUIRED, 400, code="REASON_REQUIRED")
    if getattr(original, "pgcode", None) != RAISED_BY_TRIGGER:
        return None

    text = diag.message_primary or ""
    logging.warning("Blocked by a database rule: %s", text)
    for pattern, message, status, code in _TRIGGER_BLOCKS:
        if pattern.search(text):
            return error_response(message, status, code=code)
    return error_response("This change is not allowed.", 409, code="ACTION_BLOCKED")


def handle_database_error(err):
    """App-wide handler: blocks become readable messages, other errors stay a 500."""
    db.session.rollback()
    response = block_response(err)
    if response is None:
        raise err
    return response


def register_error_handlers(app):
    app.register_error_handler(DBAPIError, handle_database_error)

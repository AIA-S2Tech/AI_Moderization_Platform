// Effective instructions of an approved action run (S2-64).
// = the project parameters (client name, system boundaries, evidence references)
//   followed by the exact text of the pinned prompt version.
// Client details go in as parameters – the prompt text itself stays standard, so a
// client-specific need never changes the prompt (Functional Design Principles).
// Used by the run panel preview and by the run record, so what is previewed is exactly
// what is run.
//
// Example:
//   buildEffectiveInstructions(version.text, {
//     clientName: "State of Example",
//     systemBoundaries: "Eligibility Mainframe (ELIG)",
//     evidenceReferences: ["EV-001 Legacy source code package v1.1"],
//   })

const NONE = "Not set";

/** "EV-001 Legacy source code package v1.1" for one evidence baseline source. */
export const formatEvidenceReference = (source) =>
  [source.id, source.name, source.version && `v${source.version}`].filter(Boolean).join(" ");

/**
 * @param {string} promptText – the pinned prompt version's text
 * @param {{ clientName?: string, systemBoundaries?: string, evidenceReferences?: string[] }} [parameters]
 * @returns {string}
 */
export const buildEffectiveInstructions = (promptText, parameters = {}) => {
  const { clientName, systemBoundaries, evidenceReferences = [] } = parameters;
  const lines = [
    "PROJECT PARAMETERS",
    `Client: ${clientName || NONE}`,
    `System boundaries: ${systemBoundaries || NONE}`,
    "Evidence references:",
    ...(evidenceReferences.length ? evidenceReferences.map((ref) => `- ${ref}`) : [`- ${NONE}`]),
  ];
  return `${lines.join("\n")}\n\n${promptText || ""}`;
};

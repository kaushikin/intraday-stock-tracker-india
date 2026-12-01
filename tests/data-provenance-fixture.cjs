// Synthetic provenance for deterministic tests. Not exchange evidence.
module.exports.master = (at) => ({
  fetchedAt: at,
  source:
    "https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json",
  contentHash: "a".repeat(64),
  exchangeVerified: false,
  verification: "Synthetic fixture; not live evidence.",
});

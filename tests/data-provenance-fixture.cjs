// Synthetic provenance for deterministic tests. Not exchange evidence.
module.exports.master = (at) => ({
  fetchedAt: at,
  source:
    "https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json",
  contentHash: "a".repeat(64),
  exchangeVerified: false,
  verification: "Synthetic fixture; not live evidence.",
});
// Synthetic cash evidence is bound to each test quote, never a wildcard identity.
module.exports.cashMaster = (at, token='3045', tradingSymbol='SBIN-EQ', tickSize=.01) => {
 const day=new Date(new Date(at).getTime()+330*60000).toISOString().slice(0,10),[y,m,d]=day.split('-');
 return {...module.exports.master(at),instrumentKind:'CASH',exchangeVerified:true,
  cash:{source:`https://nsearchives.nseindia.in/content/cm/NSE_CM_security_${d}${m}${y}.csv.gz`,reportDate:day,fetchedAt:at,contentHash:'c'.repeat(64),
   matchKey:['NSE',token,tradingSymbol,1,tickSize].join('|'),isin:'INE062A01020',series:'EQ',lotSize:1}};
};
module.exports.indexMaster = at => ({...module.exports.master(at),instrumentKind:'INDEX'});

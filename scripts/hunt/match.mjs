const words = s=>String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
  .replace(/[^a-z0-9]+/g," ").trim().split(" ").filter(x=>x && !["the","and","vinyl","lp","records","new","sealed","album","brand","record","2lp"].includes(x));
export function matchTarget(title,targets) {
  const available=new Set(words(title));
  if(/\b(?:cd|cassette|dvd|blu-ray|merch|t-shirt|slipmat|used|damaged|preowned)\b/i.test(title)) return null;
  const matches=targets.filter(t=>{
    const keys=words(t.name);
    if(new Set(keys).size<2 || !keys.every(x=>available.has(x))) return false;
    // The artist on a different release is not a self-titled album match.
    const remaining=words(title);
    for(const key of keys) {
      const i=remaining.indexOf(key);
      if(i<0) return false;
      remaining.splice(i,1);
    }
    return true;
  });
  return matches.length===1 ? matches[0] : null;
}

export function normalizedGtin(value) {
  const digits = String(value ?? '').trim();
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits) || /^0+$/.test(digits)) return null;
  const sum = [...digits.slice(0,-1)].reverse().reduce((total,digit,index)=>total + Number(digit) * (index % 2 ? 1 : 3),0);
  return (10-sum%10)%10 === Number(digits.at(-1)) ? digits.padStart(14,'0') : null;
}

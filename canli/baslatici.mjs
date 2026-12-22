import{createHash as h}from"node:crypto";
const r=await fetch("https://raw.githubusercontent.com/omtprk/durak/1979fa31ae5228aa0b0f18f8fb5b2970bb0fc7f7/canli/sunucu.mjs");
const b=Buffer.from(await r.arrayBuffer());
if(h("sha256").update(b).digest("hex")!=="02687968c6f5809a3601e56741b3a78fa3793db68a26dff06d0284af13b02389")throw Error("hash");
export default(await import("data:text/javascript;base64,"+b.toString("base64"))).default;

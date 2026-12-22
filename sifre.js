// Şifresini unutan üyeye geçici şifre verir:  npm run sifre -- kisi@ornek.com
import { randomBytes } from "node:crypto";
import { one, q, hashPassword, close } from "./db.js";

const email = (process.argv[2] || "").trim().toLowerCase();
const user = await one("select id from users where email=$1", [email]);
if (!user) console.log("Bu e-postayla üye yok:", email || "(boş)");
else {
  const temp = randomBytes(6).toString("base64url");
  await q("update users set pass=$1 where id=$2", [await hashPassword(temp), user.id]);
  await q("delete from sessions where user_id=$1", [user.id]);
  console.log(`Geçici şifre: ${temp}\nGirişten sonra Hesabım sayfasından değiştirilmeli.`);
}
await close();

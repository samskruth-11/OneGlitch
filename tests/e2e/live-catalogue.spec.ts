// An open shop page listens for catalogue changes (catalogue-channel.ts):
// once it has settled, it fetches the Supabase client and joins the shop's
// private channel. Only listens: nothing is sent to other pages.
import { expect, test } from "@playwright/test";
import { SHOP } from "./catalogue";

test("an open shop page joins its shop's live channel", async ({ page }) => {
  const topic = `realtime:catalogue:${SHOP.path.split("/").at(-1)}`;
  const socketOpened = page.waitForEvent("websocket", {
    predicate: (socket) => socket.url().includes("/realtime/"),
  });
  await page.goto(SHOP.path);
  const socket = await socketOpened;

  // The server's answer to the join. A refused join says "error" instead.
  const joined = await socket.waitForEvent("framereceived", {
    predicate: ({ payload }) =>
      String(payload).includes(topic) && String(payload).includes("phx_reply"),
  });
  expect(String(joined.payload)).toContain('"status":"ok"');
});

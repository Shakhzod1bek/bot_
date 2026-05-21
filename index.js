const TelegramBot = require("node-telegram-bot-api");
const https = require("https");
const fs = require("fs").promises;
const path = require("path");
require("dotenv").config();

const db = require("./database");

// ======================
// CONFIG
// ======================

const TOKEN = process.env.BOT_TOKEN || "6907642220:AAF3ifhVsoXY2biml7dngNRr_rSS_tghabY";

if (!TOKEN) {
  console.error("❌ BOT_TOKEN topilmadi");
  process.exit(1);
}

const DATA_FILE = path.join(__dirname, "stickers_data.json");

// ======================
// BOT INIT
// ======================

const bot = new TelegramBot(TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10
    }
  }
});

bot.deleteWebHook().catch(console.error);

// ======================
// MEMORY
// ======================

let stickerData = {};
const userState = {};

// ======================
// REACTIONS
// ======================

// Telegram standart emoji reaksiyalari ro'yxati
const EMOJI_REACTIONS = [
  "👍", "❤️", "🔥", "🥰", "👏", "😁", "🤔",
  "🤯", "😱", "🤩", "🙏", "👌", "🤣", "💯",
  "🎉", "⚡", "🏆", "💪", "😍", "🫡"
];

/**
 * Massivni tasodifiy aralashtiradi
 */
function shuffleArray(arr) {
  return [...arr].sort(() => Math.random() - 0.5);
}

/**
 * Telegram API ga to'g'ridan-to'g'ri HTTPS so'rov yuboradi
 * bot._request ishlamasa ham bu ishlaydi
 */
function telegramRequest(method, params) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(params);
    const options = {
      hostname: "api.telegram.org",
      path: `/bot${TOKEN}/${method}`,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body)
      }
    };

    const req = https.request(options, res => {
      let data = "";
      res.on("data", chunk => (data += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

/**
 * Xabarga reaksiya bosadi.
 * Agar bir emoji cheklangan bo'lsa, keyingisini sinab ko'radi.
 */
async function reactToMessage(chatId, messageId) {
  const shuffled = shuffleArray(EMOJI_REACTIONS);

  for (const emoji of shuffled) {
    try {
      const result = await telegramRequest("setMessageReaction", {
        chat_id: chatId,
        message_id: messageId,
        reaction: [{ type: "emoji", emoji }],
        is_big: false
      });

      if (result.ok) {
        return true; // muvaffaqiyatli bosdi
      }
      // ok: false bo'lsa — bu emoji cheklangan, keyingisini sinab ko'r
    } catch (e) {
      continue;
    }
  }

  return false; // hech bir reaksiya ishlamadi
}

// ======================
// TRIGGER MATCHING
// ======================

/**
 * Trigger matnda kamida bir tomoni "ochiq" bo'lgandagina mos keladi.
 *
 * Ochiq = so'z belgisi bo'lmagan narsa (bo'sh joy, tinish belgi, satr boshi/oxiri)
 *
 * Misol (trigger = "ha"):
 *   "shakhuzb"      → ikkala tomon ham harf → EMAS ✗
 *   "ham shunda"    → chap tomon ochiq (satr boshi) → HA ✓
 *   "men ha deyman" → ikkala tomon ham bo'sh joy → HA ✓
 *   "yo'q ha"       → o'ng tomon satr oxiri → HA ✓
 */
function matchesTrigger(text, trigger) {
  const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Kamida bir tomoni ochiq: old tomonida YOKI orqa tomonida so'z belgisi yo'q
  const pattern = new RegExp(
    `(?:(?<![\\wа-яёА-ЯЁ])${escaped}|${escaped}(?![\\wа-яёА-ЯЁ]))`,
    "iu"
  );

  return pattern.test(text);
}

// ======================
// HELPERS
// ======================

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function getUsername(msg) {
  return msg.from?.username || null;
}

async function noAccess(userId) {
  try {
    await bot.sendMessage(userId, "🚫 Sizda ruxsat yo'q.");
  } catch (e) {
    console.error(e.message);
  }
}

// ======================
// DATA LOAD / SAVE
// ======================

async function loadData() {
  try {
    const exists = await fs
      .access(DATA_FILE)
      .then(() => true)
      .catch(() => false);

    if (!exists) {
      stickerData = {};
      return;
    }

    const raw = await fs.readFile(DATA_FILE, "utf8");
    stickerData = JSON.parse(raw || "{}");
    console.log("✅ Data yuklandi");
  } catch (e) {
    console.error("❌ Data load xato:", e.message);
    stickerData = {};
  }
}

async function saveData() {
  try {
    await fs.writeFile(
      DATA_FILE,
      JSON.stringify(stickerData, null, 2),
      "utf8"
    );
  } catch (e) {
    console.error("❌ Save error:", e.message);
  }
}

// ======================
// START
// ======================

(async () => {
  await loadData();
})();

// ======================
// POLLING ERRORS
// ======================

bot.on("polling_error", err => {
  console.error("⚠️ Polling Error:", err.message);
});

bot.on("webhook_error", err => {
  console.error("⚠️ Webhook Error:", err.message);
});

// ======================
// MAIN MESSAGE HANDLER
// ======================

bot.on("message", async msg => {
  try {
    const userId = msg.from.id;
    const chatId = msg.chat.id;
    const text = msg.text?.trim();
    const username = getUsername(msg);

    // ======================
    // GROUP LOGIC
    // ======================

    if (
      msg.chat.type === "group" ||
      msg.chat.type === "supergroup"
    ) {
      // --- Sticker yoki GIF kelsa — reaksiya bos ---
      if (msg.sticker || msg.animation) {
        await reactToMessage(chatId, msg.message_id);
        return;
      }

      if (!text) return;

      const lower = text.toLowerCase();
      const matched = [];

      for (const trigger in stickerData) {
        if (matchesTrigger(lower, trigger.toLowerCase())) {
          const medias = stickerData[trigger];

          if (medias?.length) {
            matched.push({ trigger, medias });
          }
        }
      }

      if (!matched.length) return;

      for (let i = 0; i < matched.length; i++) {
        const current = matched[i];

        const random =
          current.medias[
            Math.floor(Math.random() * current.medias.length)
          ];

        try {
          if (random.type === "sticker") {
            await bot.sendSticker(chatId, random.file_id, {
              reply_to_message_id: msg.message_id
            });
          } else {
            await bot.sendAnimation(chatId, random.file_id, {
              reply_to_message_id: msg.message_id
            });
          }
        } catch (e) {
          console.error(
            `❌ Media send error (Trigger: ${current.trigger}):`,
            e.message
          );
        }

        if (i < matched.length - 1) {
          await delay(3000);
        }
      }

      return;
    }

    // ======================
    // PRIVATE ONLY
    // ======================

    if (msg.chat.type !== "private") return;

    // ======================
    // ACCESS
    // ======================

    if (!db.hasAccess(username)) {
      return noAccess(userId);
    }

    // ======================
    // CANCEL
    // ======================

    if (text === "/cancel") {
      delete userState[userId];
      return bot.sendMessage(userId, "❌ Jarayon bekor qilindi.");
    }

    // ======================
    // START
    // ======================

    if (text === "/start" || text === "/help") {
      delete userState[userId];
      return bot.sendMessage(
        userId,
        `📋 Buyruqlar:\n\n/newstick\n/list\n/delete\n/edit\n/preview\n/cancel\n\n⚠️ Eslatma! bot shu holatdagina stick yuboradi\nMisol uchun -ha- so'zi:\nshuhap tashamedi ❌\nshuha tashedi ✅\nhashu tashedi ✅`
      );
    }

    // ======================
    // LIST
    // ======================

    if (text === "/list") {
      const keys = Object.keys(stickerData);

      if (!keys.length) {
        return bot.sendMessage(userId, "📭 Triggerlar yo'q");
      }

      const result = keys
        .map(
          (k, i) =>
            `${i + 1}. ${escapeHtml(k)} (${stickerData[k].length})`
        )
        .join("\n");

      return bot.sendMessage(userId, result);
    }

    // ======================
    // NEWSTICK
    // ======================

    if (text === "/newstick") {
      userState[userId] = { step: "wait_trigger" };
      return bot.sendMessage(userId, "✏️ Trigger yuboring");
    }

    // ======================
    // DELETE
    // ======================

    if (text === "/delete") {
      userState[userId] = { step: "wait_delete" };
      return bot.sendMessage(userId, "🗑 Trigger yoki media yuboring");
    }

    // ======================
    // EDIT
    // ======================

    if (text === "/edit") {
      userState[userId] = { step: "wait_old_media" };
      return bot.sendMessage(userId, "♻️ Eski media yuboring");
    }

    // ======================
    // PREVIEW
    // ======================

    if (text?.startsWith("/preview")) {
      const args = text.split(" ");

      if (args.length < 2) {
        return bot.sendMessage(userId, "⚠️ Trigger yozing");
      }

      const trigger = args.slice(1).join(" ");
      const medias = stickerData[trigger];

      if (!medias?.length) {
        return bot.sendMessage(userId, "❌ Trigger topilmadi");
      }

      for (const media of medias) {
        try {
          if (media.type === "sticker") {
            await bot.sendSticker(userId, media.file_id);
          } else {
            await bot.sendAnimation(userId, media.file_id);
          }
        } catch (e) {
          console.error("Preview yuborishda xato:", e.message);
        }
      }

      return;
    }

    // ======================
    // STATES
    // ======================

    const state = userState[userId];
    if (!state) return;

    // ======================
    // WAIT TRIGGER
    // ======================

    if (state.step === "wait_trigger") {
      if (!text) {
        return bot.sendMessage(userId, "⚠️ Faqat text yuboring");
      }

      if (stickerData[text]) {
        return bot.sendMessage(userId, "❌ Trigger mavjud");
      }

      userState[userId] = { step: "wait_media", trigger: text };

      return bot.sendMessage(
        userId,
        "✅ Endi media yuboring.\nTugatish: /done"
      );
    }

    // ======================
    // WAIT MEDIA
    // ======================

    if (state.step === "wait_media") {
      if (text === "/done") {
        delete userState[userId];
        return bot.sendMessage(userId, "✅ Saqlandi");
      }

      const media = msg.sticker || msg.animation;

      if (!media) {
        return bot.sendMessage(userId, "⚠️ Sticker yoki GIF yuboring");
      }

      if (!stickerData[state.trigger]) {
        stickerData[state.trigger] = [];
      }

      const exists = stickerData[state.trigger].find(
        x => x.file_id === media.file_id
      );

      if (exists) {
        return bot.sendMessage(userId, "⚠️ Bu media mavjud");
      }

      stickerData[state.trigger].push({
        type: msg.sticker ? "sticker" : "animation",
        file_id: media.file_id
      });

      await saveData();

      return bot.sendMessage(
        userId,
        `✅ Qo'shildi (${stickerData[state.trigger].length})`
      );
    }

    // ======================
    // DELETE ACTION
    // ======================

    if (state.step === "wait_delete") {
      const media = msg.sticker || msg.animation;

      if (text) {
        if (!stickerData[text]) {
          delete userState[userId];
          return bot.sendMessage(userId, "❌ Trigger topilmadi");
        }

        delete stickerData[text];
        await saveData();
        delete userState[userId];

        return bot.sendMessage(userId, "🗑 Trigger o'chirildi");
      }

      if (media) {
        let found = false;

        for (const trigger in stickerData) {
          const before = stickerData[trigger].length;

          stickerData[trigger] = stickerData[trigger].filter(
            x => x.file_id !== media.file_id
          );

          if (stickerData[trigger].length < before) {
            found = true;
          }

          if (stickerData[trigger].length === 0) {
            delete stickerData[trigger];
          }
        }

        if (found) {
          await saveData();
        }

        delete userState[userId];

        return bot.sendMessage(
          userId,
          found ? "🗑 Media o'chirildi" : "❌ Media topilmadi"
        );
      }
    }

    // ======================
    // EDIT OLD
    // ======================

    if (state.step === "wait_old_media") {
      const media = msg.sticker || msg.animation;

      if (!media) {
        return bot.sendMessage(userId, "⚠️ Eski media yuboring");
      }

      userState[userId] = {
        step: "wait_new_media",
        old_file_id: media.file_id
      };

      return bot.sendMessage(userId, "✅ Endi yangi media yuboring");
    }

    // ======================
    // EDIT NEW
    // ======================

    if (state.step === "wait_new_media") {
      const media = msg.sticker || msg.animation;

      if (!media) {
        return bot.sendMessage(userId, "⚠️ Yangi media yuboring");
      }

      let updated = false;

      for (const trigger in stickerData) {
        stickerData[trigger] = stickerData[trigger].map(item => {
          if (item.file_id === state.old_file_id) {
            updated = true;
            return {
              type: msg.sticker ? "sticker" : "animation",
              file_id: media.file_id
            };
          }
          return item;
        });
      }

      if (updated) {
        await saveData();
      }

      delete userState[userId];

      return bot.sendMessage(
        userId,
        updated ? "♻️ Media almashtirildi" : "❌ Eski media topilmadi"
      );
    }
  } catch (e) {
    console.error("❌ Main Error:", e);
  }
});

// ======================
// GLOBAL ERRORS
// ======================

process.on("unhandledRejection", reason => {
  console.error("⚠️ Unhandled Rejection:", reason);
});

process.on("uncaughtException", error => {
  console.error("⚠️ Uncaught Exception:", error);
});

console.log("🤖 Bot muvaffaqiyatli ishga tushdi");

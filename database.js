// ============================================================
//  DATABASE.JS — Ruxsatli foydalanuvchilar va huquqlar
//  Bu faylni faqat siz (bot egasi) tahrirlaysiz
// ============================================================

const database = {

  // ----------------------------------------------------------
  //  SUPER ADMIN — hamma narsani qila oladi:
  //  trigger qo'shish, o'chirish, ko'rish, foydalanuvchi boshqarish
  //  Telegram username (@ belgisisiz, kichik harf)
  // ----------------------------------------------------------
  superAdmins: [
    "shakhuzb",   // <-- o'z username'ingizni yozing
  ],

  // ----------------------------------------------------------
  //  ADMINLAR — trigger qo'shish, ko'rish mumkin
  //  LEKIN o'chira olmaydi va foydalanuvchi boshqara olmaydi
  // ----------------------------------------------------------
  admins: [
    "shakhuzb",
    "m4xmudovv",
    "lxz_401",
  ],

  // ----------------------------------------------------------
  //  ODDIY FOYDALANUVCHILAR — faqat trigger qo'sha oladi
  //  O'chira olmaydi, ro'yxatni ko'ra olmaydi
  // ----------------------------------------------------------
  users: [
    "m4xmudovv",
    "lxz_401",
  ],

};

// Huquq tekshirish funksiyalari
function isSuperAdmin(username) {
  if (!username) return false;
  return database.superAdmins.map(u => u.toLowerCase()).includes(username.toLowerCase());
}

function isAdmin(username) {
  if (!username) return false;
  return database.admins.map(u => u.toLowerCase()).includes(username.toLowerCase());
}

function isUser(username) {
  if (!username) return false;
  return database.users.map(u => u.toLowerCase()).includes(username.toLowerCase());
}

// Umumiy — buyruq bera oladimi?
function hasAccess(username) {
  return isSuperAdmin(username) || isAdmin(username) || isUser(username);
}

// Trigger o'chira oladimi?
function canDelete(username) {
  return isSuperAdmin(username);
}

// Ro'yxatni ko'ra oladimi?
function canList(username) {
  return isSuperAdmin(username) || isAdmin(username);
}

module.exports = {
  isSuperAdmin,
  isAdmin,
  isUser,
  hasAccess,
  canDelete,
  canList,
};

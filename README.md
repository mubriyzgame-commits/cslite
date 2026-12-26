# CS Online

Brauzerdə oynanan komanda oyunu (T vs CT). Node.js + WebSocket + Three.js.

## Lokal işə salma
    npm install
    npm start
Brauzerdə http://localhost:3000 aç. Test üçün iki pəncərə aç: biri lobbi yaradır, o biri qoşulur.

## Render-də yerləşdirmə
1. Qovluğu GitHub repozitoriyasına yüklə.
2. Render → New → Web Service → repo seç.
3. Build Command: `npm install`  |  Start Command: `npm start`
4. Deploy. Render WebSocket-i avtomatik dəstəkləyir (wss).

## Oyun qaydaları
- Lobbi yarat və ya qoşul, T / CT komandasını seç, sahibi "Oyunu başlat" basır.
- Raund: 10 san alış vaxtı → 115 san döyüş. Komanda tam məhv edilərsə raund bitir; vaxt bitərsə CT qazanır.
- Başlanğıc pul $800. Qələbə $3250, məğlubiyyət $1400-dən başlayır, öldürmə silaha görə mükafat verir.
- Sağ qalanlar silahlarını növbəti raunda saxlayır.

## 13 silah
Bıçaq · Glock-18 · USP-S · Desert Eagle · MP9 · MP5-SD · P90 · Galil AR · AK-47 · M4A4 · SSG 08 · AWP · Nova

## İdarəetmə
WASD hərəkət, Space tullanma, Shift yavaş yeriş, sol klik atəş, sağ klik snayper zoom, R doldurma, 1/2/3 silah, B alış, Tab xal cədvəli, Esc siçanı burax.

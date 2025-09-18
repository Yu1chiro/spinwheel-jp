require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const admin = require('firebase-admin');

// Inisialisasi Express
const app = express();
const PORT = process.env.PORT || 3000;

const privateKey = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');

admin.initializeApp({
  credential: admin.credential.cert({
    type: "service_account",
    projectId: process.env.FIREBASE_PROJECT_ID,
    privateKeyId: process.env.FIREBASE_PRIVATE_KEY_ID,
    privateKey: privateKey,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    clientId: process.env.FIREBASE_CLIENT_ID,
    authUri: process.env.FIREBASE_AUTH_URI,
    tokenUri: process.env.FIREBASE_TOKEN_URI,
    authProviderX509CertUrl: process.env.FIREBASE_AUTH_PROVIDER_CERT_URL,
    clientC509CertUrl: process.env.FIREBASE_CLIENT_CERT_URL,
    universeDomain: process.env.FIREBASE_UNIVERSE_DOMAIN
  }),
  databaseURL: 'https://spin-wheel-484ff-default-rtdb.firebaseio.com/'
});
const db = admin.database();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// =================================================================
// DATA PESERTA (HANYA ADA DI SERVER)
// =================================================================
const initialParticipants = [
    "Agus Pramana",
    "Wira Jaya Kusuma",
    "Komang Hartanta Prabawa",
    "Ardyana",
    "Anggi Prasintya",
    "Aris Kusuma Jaya",
    "Asti Riani",
    "Dianita Ardiana Putri",
    "Dianita Kanya Landy",
    "Dita Wulantari",
    "Dwi Armadi Putra",
    "Erix Wiguna",
    "Evans Amarah Wijaya",
    "Exl Surya Arikesa",
    "Juli Artini",
    "Marcelliano Jumeda",
    "Rina Apriliani",
    "Ririn",
    "Sherlie Wijaya Putri",
    "Subrata",
    "Sujaya",
    "Tarisa Mahayani Ratu Rohdmann",
    "Weda Yana",
    "Widi Rediasa",
    "Adi Rastya",
    "Apria Jelita Yanti",
    "Ayu Sinta",
    "Novi Ayuni",
    "Agus Setiawan",
    "Anom Utama",
    "Rista Beliartawan",
    "Satyani Anggara Wati",
    "Deby Dewantari",
    "Dita Juniawan",
    "Agus Dharma Saputra"
];

// Salinan daftar peserta yang akan dimodifikasi selama putaran
let currentParticipants = [...initialParticipants];

// =================================================================
// MIDDLEWARE AUTENTIKASI
// =================================================================
const authMiddleware = (req, res, next) => {
    if (req.cookies.session === 'admin_valid') {
        next();
    } else {
        res.redirect('/login'); // redirect ke rute /login
    }
};

// =================================================================
// ROUTES
// =================================================================

// Halaman utama
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/admin', authMiddleware, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Proses Login Admin
app.post('/login', (req, res) => {
    const { username, password } = req.body;
    if (username === process.env.ADMIN_USERNAME && password === process.env.ADMIN_PASSWORD) {
        res.cookie('session', 'admin_valid', { 
            httpOnly: true, // Cookie tidak bisa diakses via JavaScript client
            secure: process.env.NODE_ENV === 'production', // Hanya kirim via HTTPS di produksi
            maxAge: 3600000 // 1 jam
        });
        res.redirect('/admin');
    } else {
        res.redirect('/login?error=1');
    }
});

// Logout
app.get('/logout', (req, res) => {
    res.clearCookie('session');
    res.redirect('/login');
});


// =================================================================
// API ENDPOINTS (HANYA UNTUK ADMIN)
// =================================================================

// API untuk memutar roda
app.post('/api/spin', authMiddleware, async (req, res) => {
    if (currentParticipants.length === 0) {
        return res.status(400).json({ message: 'Semua peserta sudah menang!' });
    }
    // 1. Pilih pemenang secara acak
    const winnerIndexInPool = Math.floor(Math.random() * currentParticipants.length);
    const winner = currentParticipants[winnerIndexInPool];

    
    // Langsung buat segmen roda dari SEMUA peserta yang tersisa SAAT INI (termasuk pemenang)
    // Tidak perlu loop sama sekali.
    let wheelSegments = [...currentParticipants];
    
    // Acak posisi semua nama di roda
    wheelSegments.sort(() => Math.random() - 0.5);

    // Setelah diacak, baru cari di mana posisi pemenangnya
    const winnerIndexOnWheel = wheelSegments.indexOf(winner);

    // 2. Hapus pemenang dari daftar untuk putaran BERIKUTNYA
    // (Dipindahkan ke bawah agar semua peserta masuk ke wheelSegments)
    currentParticipants.splice(currentParticipants.indexOf(winner), 1);

    // =================================================================

    // 3. Siapkan data для dikirim ke Firebase
    const spinDataForFirebase = {
        segments: wheelSegments,      // Daftar nama di roda
        winnerName: winner,           // Nama pemenang
        winnerIndex: winnerIndexOnWheel, // Posisi pemenang di roda
        timestamp: Date.now()
    };
    
    try {
        // 4. Simpan ke daftar riwayat pemenang (opsional, untuk admin)
        await db.ref('winners').push({ winnerName: winner, timestamp: Date.now() });

        // 5. Update data putaran terakhir
        await db.ref('latestSpin').set(spinDataForFirebase);

        res.json({ message: `Pemenang adalah ${winner}!`, winner: spinDataForFirebase });
    } catch (error) {
        res.status(500).json({ message: 'Gagal menyimpan data ke Firebase.', error: error.message });
    }
});
// API untuk mendapatkan daftar pemenang
app.get('/api/winners', async (req, res) => {
    try {
        const snapshot = await db.ref('winners').once('value');
        res.json(snapshot.val() || {});
    } catch (error) {
        res.status(500).json({ message: 'Gagal mengambil data pemenang.', error: error.message });
    }
});

// API untuk mereset semua data
app.post('/api/reset', authMiddleware, async (req, res) => {
    try {
        // 1. Hapus data di Firebase
        await db.ref('winners').remove();
        // PASTIKAN MENGHAPUS 'latestSpin', BUKAN 'latestWinner'
        await db.ref('latestSpin').remove(); 

        // 2. Kembalikan daftar peserta di server ke kondisi awal
        currentParticipants = [...initialParticipants];
        
        res.json({ message: 'Semua data berhasil direset.' });
    } catch (error) {
        res.status(500).json({ message: 'Gagal mereset data.', error: error.message });
    }
});

// Jalankan server
app.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
});
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, setPersistence, browserLocalPersistence, sendPasswordResetEmail, sendEmailVerification, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

try { const _n = new URLSearchParams(location.search).get("n"); if (_n && /^[a-z0-9-]{3,60}$/.test(_n)) localStorage.setItem("domino_nid", _n); } catch (e) {}
const firebaseConfig = {
  apiKey: "AIzaSyB0y7cFZ-HnGrasLsg-HTeWXvenZSZzSpQ",
  authDomain: "domino-bienestar.firebaseapp.com",
  projectId: "domino-bienestar",
  storageBucket: "domino-bienestar.firebasestorage.app",
  messagingSenderId: "68194219142",
  appId: "1:68194219142:web:cf68e1a910584c963f4d07"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Seguridad: solo entra quien confirmó que el correo es suyo (las reglas de Firestore lo exigen).
// Así nadie puede crearse una cuenta con el correo de otra persona y entrar en su lugar.
async function correoConfirmado(u) {
    if (!u || u.emailVerified) return !!u;
    try { await u.reload(); } catch (e) { /* sin conexión: se revisa en el próximo ingreso */ }
    if (u.emailVerified) { try { await u.getIdToken(true); } catch (e) {} return true; }
    return false;
}
async function pedirConfirmacion(u, email) {
    let enviado = true;
    try { await sendEmailVerification(u); } catch (e) { enviado = false; }
    try { await signOut(auth); } catch (e) {}
    const err = new Error(enviado
        ? `Falta confirmar que ${email} es tu correo. Te mandamos un mail: abrilo, tocá el enlace y volvé a ingresar.`
        : `Falta confirmar que ${email} es tu correo. Buscá el mail que te mandamos (también en spam), tocá el enlace y volvé a ingresar.`);
    err.propio = true; throw err;
}

// Ingreso "líquido" (dom-login.js): el botón se divide en los campos y al entrar se vuelve a unir
const mensajeError = (e) => {
    const c = (e && e.code) || '';
    if (c.includes('too-many-requests')) return 'Demasiados intentos. Esperá unos minutos y probá de nuevo.';
    if (c.includes('network')) return 'No hay conexión. Revisá internet y probá de nuevo.';
    if (c.includes('invalid-email')) return 'El correo no tiene un formato válido.';
    return 'Credenciales incorrectas. Verificá tu email y contraseña.';
};
window.__dl = window.DomLogin.mount(document.getElementById('dl-host'), {
    campos: [
        { nombre: 'email', etiqueta: 'Correo electrónico', tipo: 'email', autocomplete: 'username' },
        { nombre: 'clave', etiqueta: 'Contraseña', tipo: 'password', autocomplete: 'current-password' }
    ],
    boton: 'Ingresar', enviando: 'Ingresando…', listo: 'Bienvenido',
    enviar: async (v) => {
        try {
            await setPersistence(auth, browserLocalPersistence);
            const cred = await signInWithEmailAndPassword(auth, v.email, v.clave);
            if (!(await correoConfirmado(cred.user))) await pedirConfirmacion(cred.user, v.email);
        } catch (error) { if (error && error.propio) throw error; console.error(error); throw new Error(mensajeError(error)); }
    },
    hecho: () => window.location.replace('portal-cliente.html?n=' + encodeURIComponent((() => { try { return new URLSearchParams(location.search).get('n') || localStorage.getItem('domino_nid') || ''; } catch (e) { return ''; } })()))
});

document.getElementById('link-recuperar').addEventListener('click', async (e) => {
    e.preventDefault();
    const email = (window.__dl.valores().email || '').trim();
    if (!email) {
        window.__dl.abrir();
        alert("Escribí tu correo y volvé a tocar «¿Olvidaste tu contraseña?».");
        return;
    }
    try {
        await sendPasswordResetEmail(auth, email);
        alert("Te enviamos un email para restablecer tu contraseña.");
    } catch (error) {
        alert("Error al enviar el email. Verificá que el email sea correcto.");
    }
});
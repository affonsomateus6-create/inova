// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyC-gQCiOxPvXJZbZqzH4MVoz58ty-L2q78",
  authDomain: "inova-4d8b5.firebaseapp.com",
  projectId: "inova-4d8b5",
  storageBucket: "inova-4d8b5.firebasestorage.app",
  messagingSenderId: "365651633496",
  appId: "1:365651633496:web:c51c33889ac7793396b12d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// ---------------------------------------------------------------------
// Seções criadas a partir do app acima
// ---------------------------------------------------------------------
// Authentication: login e cadastro com e-mail e senha (authService.js).
// A sessão fica guardada pelo próprio SDK e sobrevive a recarregar a página.
export const auth = getAuth(app);

// Cloud Firestore: perfil de cada usuário em users/{uid} (perfilService.js)
// e respostas do onboarding em users/{uid}/onboarding/profile.
export const db = getFirestore(app);

// Cloud Functions (região de São Paulo): checkout, cancelamento e área administrativa de planos (planosBridge.js).
// A cobrança e o plano só mudam NO SERVIDOR; o app apenas pede e lê.
export const functions = getFunctions(app, "southamerica-east1");

// A apiKey do Firebase identifica o projeto, não é segredo: quem protege os
// dados são o Authentication e as regras de segurança (firestore.rules).
export { firebaseConfig };
export default app;

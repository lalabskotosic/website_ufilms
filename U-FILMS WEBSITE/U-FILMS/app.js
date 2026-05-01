const SUPABASE_URL = "https://wtfrvnrikjmbmiyljtec.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind0ZnJ2bnJpa2ptYm1peWxqdGVjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUwMzExODQsImV4cCI6MjA5MDYwNzE4NH0.wFZqLC6iKdniaMkxdrbG6BaMfJsQhRHTNqkmN-3i-AI";
const DISABLE_MAGIC_LINK = true; // TEMP: avoids email rate limits during development

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { headers: { 'apikey': SUPABASE_ANON_KEY } },
  db: { schema: 'public' }
});

// === COMMENT SYSTEM - CRITICAL: Define getCurrentUser EARLY so it's available to all functions ===
// This MUST be at the top level, BEFORE any page wiring functions run
window.getCurrentUser = async function getCurrentUser() {
  try {
    // Try real Supabase auth first
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (user) return user;
  } catch (e) {
    // Ignore auth errors, fall back to dev session
  }
  
  // Fall back to dev session for development
  if (DISABLE_MAGIC_LINK) {
    const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
    if (devSession?.user) {
      return devSession.user;
    }
  }
  return null;
};

let cachedFilms = [];
let activeProfileId = "default";
let currentUserKey = "guest";
let currentMyListStorageKey = "myListTitles:guest:default";
let myListSet = new Set(JSON.parse(localStorage.getItem(currentMyListStorageKey) || "[]"));

const fallbackFilms = [
  { title: "Gentle Giant", category: "Popular", poster_url: "Images/Gentle.png" },
  { title: "Urban Legend", category: "Popular", poster_url: "https://images.unsplash.com/photo-1489599099827-2e6bad219ff7?w=500" },
  { title: "Deep Ocean", category: "Popular", poster_url: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=500" },
  { title: "Red Horizon", category: "Action", poster_url: "https://images.unsplash.com/photo-1544746848-0081b9f54875?w=500" },
  { title: "Quiet City", category: "Drama", poster_url: "https://images.unsplash.com/photo-1571171638498-39032f1e609e?w=500" },
  { title: "Night Pulse", category: "Sci-Fi", poster_url: "https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=500" },
  { title: "Behind The Lens", category: "Documentary", poster_url: "https://images.unsplash.com/photo-1592081261853-8e7f0ff5a982?w=500" },
  { title: "Golden Canvas", category: "Painting", poster_url: "https://images.unsplash.com/photo-1460661419201-fd4cecdf8a8b?w=500" },
  { title: "Award Night", category: "Awarded", poster_url: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=500" }
];

function normalizeCategory(value) {
  return (value || "").toLowerCase().replace(/[_\s]+/g, " ").trim();
}

function escapeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Toast notification function


// --- Ensure language picker is initialized after all scripts and DOM are ready ---
window.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    wireLanguagePicker();
    console.log("Language picker initialized");
    // Add z-index to dropdown for safety
    const dropdown = document.querySelector('[data-lang-dropdown]');
    if (dropdown) dropdown.style.zIndex = 9999;
  }, 0);
});
function showToast(message, duration = 3000) {
  // Remove existing toast if any
  const existingToast = document.querySelector(".toast-notification");
  if (existingToast) existingToast.remove();
  
  const toast = document.createElement("div");
  toast.className = "toast-notification";
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    bottom: 100px;
    left: 50%;
    transform: translateX(-50%);
    background: #e50914;
    color: white;
    padding: 12px 24px;
    border-radius: 8px;
    font-weight: 600;
    z-index: 1000;
    animation: toastSlideUp 0.3s ease-out;
  `;
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.style.animation = "toastFadeOut 0.3s ease-out";
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// Add toast animations
const toastStyle = document.createElement("style");
toastStyle.textContent = `
  @keyframes toastSlideUp {
    from { opacity: 0; transform: translateX(-50%) translateY(20px); }
    to { opacity: 1; transform: translateX(-50%) translateY(0); }
  }
  @keyframes toastFadeOut {
    from { opacity: 1; transform: translateX(-50%) translateY(0); }
    to { opacity: 0; transform: translateX(-50%) translateY(-10px); }
  }
`;
document.head.appendChild(toastStyle);

function resolvePoster(film) {
  const rawPoster = (film?.poster_url || "").trim();
  const titleKey = (film?.title || "").toLowerCase().trim();
  if (rawPoster && !rawPoster.startsWith("pending://")) return rawPoster;
  if (titleKey === "gentle giant") return "Images/Gentle.png";
  return "https://images.unsplash.com/photo-1489599099827-2e6bad219ff7?w=500";
}

function resolveVideoUrl(film) {
  const rawVideo = (film?.video_url || "").trim();
  if (rawVideo && !rawVideo.startsWith("pending://")) return rawVideo;
  return "";
}

function mapFilmToRowCategory(film) {
  const c = normalizeCategory(film?.category);
  if (!c) return "popular";
  if (c.includes("award")) return "awarded";
  if (c.includes("paint") || c.includes("art")) return "painting";
  if (c.includes("document")) return "documentary";
  if (c.includes("drama")) return "drama";
  if (c.includes("sci") || c.includes("science")) return "sci-fi";
  if (c.includes("action")) return "action";
  if (c.includes("movie") || c.includes("popular")) return "popular";
  return "popular";
}

function getUserKey(session) {
  return (session?.user?.email || session?.user?.id || "guest").toLowerCase();
}

function getProfilesStorageKey(userKey) {
  return `profiles:${userKey}`;
}

function getActiveProfileStorageKey(userKey) {
  return `activeProfile:${userKey}`;
}

function getDefaultProfiles() {
  return [{ id: "default", name: "Main Profile", avatar: "Images/batman.jpeg" }];
}

function getProfiles(userKey) {
  return JSON.parse(localStorage.getItem(getProfilesStorageKey(userKey)) || "null") || getDefaultProfiles();
}

function saveProfiles(userKey, profiles) {
  localStorage.setItem(getProfilesStorageKey(userKey), JSON.stringify(profiles));
}

async function syncProfilesFromDb(session) {
  if (!session?.user?.id) return;
    const userKey = getUserKey(session); // Get the user key from the session
  try {
    const { data, error } = await supabaseClient
        .from("user_profiles")
      .select("id,name,avatar_url,is_active")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: true });
    if (error || !Array.isArray(data) || !data.length) return;
    const mapped = data.map((row) => ({
      id: row.id || `p-${Math.random().toString(36).slice(2)}`,
      name: row.name || "Profile",
      avatar: row.avatar_url || "Images/batman.jpeg"
    }));
    saveProfiles(userKey, mapped);
    const active = data.find((row) => row.is_active)?.id || mapped[0]?.id;
    if (active) localStorage.setItem(getActiveProfileStorageKey(userKey), active);
  } catch (_err) {}
}

function loadProfileContext(session) {
  currentUserKey = getUserKey(session);
  const profiles = getProfiles(currentUserKey);
  const savedActive = localStorage.getItem(getActiveProfileStorageKey(currentUserKey)) || profiles[0]?.id || "default";
  activeProfileId = profiles.some((p) => p.id === savedActive) ? savedActive : (profiles[0]?.id || "default");
  localStorage.setItem(getActiveProfileStorageKey(currentUserKey), activeProfileId);
  currentMyListStorageKey = `myListTitles:${currentUserKey}:${activeProfileId}`;
  myListSet = new Set(JSON.parse(localStorage.getItem(currentMyListStorageKey) || "[]"));
  return { profiles, activeProfileId };
}

function getPage() {
  return document.body.dataset.page || "";
}

function getEmailProviderUrl(email) {
  const domain = (email.split("@")[1] || "").toLowerCase();
  if (domain.includes("gmail")) return "https://mail.google.com";
  if (domain.includes("outlook") || domain.includes("hotmail") || domain.includes("live")) return "https://outlook.live.com/mail/";
  if (domain.includes("yahoo")) return "https://mail.yahoo.com";
  return "https://mail.google.com";
}

async function captureEmailLead(email, source = "signup") {
  const { error } = await supabaseClient.from("email_leads").upsert(
    { email, source, updated_at: new Date().toISOString() },
    { onConflict: "email" }
  );
  return error ? `Could not save email lead: ${error.message}` : null;
}

async function sendEmailLink(email, source = "signup") {
  // Do not block login if lead capture fails.
  const leadWarning = await captureEmailLead(email, source);
  localStorage.setItem("pendingEmail", email);
  const redirectTo = `${window.location.origin}${window.location.pathname.replace(/[^/]+$/, "signup-plan.html")}`;

  if (DISABLE_MAGIC_LINK) {
    localStorage.setItem("devSession", JSON.stringify({
      user: {
        id: `dev-${email.toLowerCase()}`,
        email,
        created_at: new Date().toISOString()
      }
    }));
    return { leadWarning };
  }

  const { error } = await supabaseClient.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: redirectTo }
  });
  if (error) throw error;
  return { leadWarning };
}

async function requireAuth() {
  const { data } = await supabaseClient.auth.getSession();
  if (!data.session) {
    if (DISABLE_MAGIC_LINK) {
      const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
      if (devSession?.user?.email) return devSession;
    }
    window.location.href = "home.html";
    return null;
  }
  return data.session;
}

function wireAuthForms() {
  const forms = document.querySelectorAll("[data-auth-form]");
  forms.forEach((form) => {
    const emailInput = form.querySelector("input[type='email']");
    const msg = form.querySelector("[data-msg]");
    const submitBtn = form.querySelector("button[type='submit']");
    const baseBtnText = submitBtn ? submitBtn.textContent : "Send Link";
    let timerId = null;

    const getCooldownKey = () => `otpCooldown:${(emailInput?.value || "").trim().toLowerCase()}`;
    const getCooldownSuccessKey = () => `otpCooldownSuccess:${(emailInput?.value || "").trim().toLowerCase()}`;
    const remainingSeconds = () => {
      const key = getCooldownKey();
      const okKey = getCooldownSuccessKey();
      if (!key.endsWith(":") && localStorage.getItem(okKey) === "1") {
        const lastSentMs = Number(localStorage.getItem(key) || "0");
        return Math.max(0, Math.ceil((65000 - (Date.now() - lastSentMs)) / 1000));
      }
      return 0;
    };

    const stopTimer = () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const renderCooldown = () => {
      if (!submitBtn) return;
      const remain = remainingSeconds();
      if (remain > 0) {
        submitBtn.disabled = true;
        submitBtn.textContent = `Resend in ${remain}s`;
        msg.textContent = `Please wait ${remain}s before requesting another email link.`;
      } else {
        submitBtn.disabled = false;
        submitBtn.textContent = baseBtnText;
      }
    };

    const startTimer = () => {
      stopTimer();
      renderCooldown();
      timerId = setInterval(() => {
        renderCooldown();
        if (remainingSeconds() <= 0) stopTimer();
      }, 1000);
    };

    if (emailInput) {
      emailInput.addEventListener("input", () => {
        renderCooldown();
      });
      emailInput.addEventListener("blur", () => {
        if (remainingSeconds() > 0) startTimer();
      });
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = (emailInput.value || "").trim();
      if (!email) return;

      const cooldownKey = `otpCooldown:${email.toLowerCase()}`;
      const cooldownOkKey = `otpCooldownSuccess:${email.toLowerCase()}`;
      const lastSentMs = Number(localStorage.getItem(cooldownKey) || "0");
      const nowMs = Date.now();
      const waitSeconds = Math.ceil((65000 - (nowMs - lastSentMs)) / 1000);
      const hadSuccessfulSend = localStorage.getItem(cooldownOkKey) === "1";
      if (hadSuccessfulSend && waitSeconds > 0) {
        msg.textContent = `Please wait ${waitSeconds}s before requesting another email link.`;
        startTimer();
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      msg.textContent = "Sending secure email link...";
      try {
        const result = await sendEmailLink(email, form.dataset.authForm || "signup");
        localStorage.setItem(cooldownKey, String(Date.now()));
        localStorage.setItem(cooldownOkKey, "1");
        startTimer();
        msg.textContent = result?.leadWarning
          ? `Email link sent. Check your inbox. (${result.leadWarning})`
          : "Email link sent. Check your inbox.";
        window.location.href = DISABLE_MAGIC_LINK ? "signup-plan.html" : "signup-verify.html";
      } catch (err) {
        const message = (err && err.message) ? err.message : "Failed to send link.";
        if (message.toLowerCase().includes("rate limit")) {
          localStorage.removeItem(cooldownOkKey);
          msg.textContent = "Too many requests. Please wait about 60 seconds, then try again.";
        } else {
          localStorage.removeItem(cooldownOkKey);
          msg.textContent = message;
        }
      } finally {
        if (remainingSeconds() <= 0 && submitBtn) submitBtn.disabled = false;
      }
    });
  });
}

function wireVerifyPage() {
  const email = localStorage.getItem("pendingEmail") || "";
  const emailRef = document.querySelector("[data-pending-email]");
  const openInbox = document.querySelector("[data-open-inbox]");
  const resend = document.querySelector("[data-resend]");
  const msg = document.querySelector("[data-msg]");

  if (emailRef) emailRef.textContent = email || "your email";
  if (openInbox) openInbox.href = getEmailProviderUrl(email);
  if (resend) {
    resend.addEventListener("click", async () => {
      if (!email) return;
      msg.textContent = "Resending link...";
      try {
        await sendEmailLink(email, "resend");
        msg.textContent = "New link sent.";
      } catch (err) {
        msg.textContent = err.message || "Could not resend.";
      }
    });
  }
}

function wireFaq() {
  const buttons = document.querySelectorAll("[data-faq-btn]");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const answer = btn.nextElementSibling;
      if (!answer || !answer.classList.contains("faq-answer")) return;
      answer.classList.toggle("open");
      const icon = btn.querySelector("span");
      if (icon) icon.textContent = answer.classList.contains("open") ? "-" : "+";
    });
  });
}

function wireHome3D() {
  const cards = document.querySelectorAll(".js-tilt-card");
  cards.forEach((card) => {
    card.addEventListener("mousemove", (event) => {
      const rect = card.getBoundingClientRect();
      const relativeX = (event.clientX - rect.left) / rect.width;
      const relativeY = (event.clientY - rect.top) / rect.height;
      const rotateY = (relativeX - 0.5) * 8;
      const rotateX = (0.5 - relativeY) * 7;
      card.style.transform = `perspective(950px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-4px)`;
    });
    card.addEventListener("mouseleave", () => {
      card.style.transform = "";
    });
  });

  const hero = document.querySelector(".hero");
  if (!hero) return;
  hero.addEventListener("mousemove", (event) => {
    const rect = hero.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * 4;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * 4;
    hero.style.backgroundPosition = `center calc(50% + ${y.toFixed(1)}px)`;
    hero.style.transform = `perspective(1200px) rotateX(${(-y / 9).toFixed(2)}deg) rotateY(${(x / 9).toFixed(2)}deg)`;
  });
  hero.addEventListener("mouseleave", () => {
    hero.style.backgroundPosition = "";
    hero.style.transform = "";
  });

  requestAnimationFrame(() => {
    document.body.classList.add("home-loaded");
  });
}

function wireCursorGlow() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  const glow = document.createElement("div");
  glow.className = "cursor-glow";
  document.body.appendChild(glow);

  let targetX = window.innerWidth / 2;
  let targetY = window.innerHeight / 2;
  let x = targetX;
  let y = targetY;

  const animate = () => {
    x += (targetX - x) * 0.11;
    y += (targetY - y) * 0.11;
    glow.style.left = `${x}px`;
    glow.style.top = `${y}px`;
    requestAnimationFrame(animate);
  };
  animate();

  window.addEventListener("mousemove", (event) => {
    targetX = event.clientX;
    targetY = event.clientY;
  });
}

function wireHomeThreeScene() {
  const mount = document.querySelector(".hero-three-bg");
  if (!mount || !window.THREE) return;

  const scene = new window.THREE.Scene();
  const camera = new window.THREE.PerspectiveCamera(55, mount.clientWidth / mount.clientHeight, 0.1, 1000);
  const renderer = new window.THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  mount.appendChild(renderer.domElement);

  camera.position.z = 30;

  const count = 760;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const i3 = i * 3;
    positions[i3] = (Math.random() - 0.5) * 90;
    positions[i3 + 1] = (Math.random() - 0.5) * 40;
    positions[i3 + 2] = (Math.random() - 0.5) * 65;
  }

  const geometry = new window.THREE.BufferGeometry();
  geometry.setAttribute("position", new window.THREE.BufferAttribute(positions, 3));
  const material = new window.THREE.PointsMaterial({
    color: 0x7a75ff,
    size: 0.15,
    transparent: true,
    opacity: 0.62
  });
  const stars = new window.THREE.Points(geometry, material);
  scene.add(stars);

  const ambient = new window.THREE.AmbientLight(0xffffff, 0.65);
  scene.add(ambient);

  let mouseX = 0;
  let mouseY = 0;
  window.addEventListener("mousemove", (event) => {
    mouseX = (event.clientX / window.innerWidth - 0.5) * 2;
    mouseY = (event.clientY / window.innerHeight - 0.5) * 2;
  });

  const onResize = () => {
    const width = mount.clientWidth || 1;
    const height = mount.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", onResize);

  const animate = () => {
    stars.rotation.y += 0.0006;
    stars.rotation.x += 0.00025;
    stars.rotation.x += (mouseY * 0.0013 - stars.rotation.x) * 0.02;
    stars.rotation.y += (mouseX * 0.0018 - stars.rotation.y) * 0.02;
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  };
  animate();
}

function wireSectionMotion() {
  const sections = Array.from(document.querySelectorAll(".motion-section"));
  if (!sections.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const index = sections.indexOf(entry.target);
      const delayMs = Math.max(0, index) * 120;
      window.setTimeout(() => {
        entry.target.classList.add("in-view");
      }, delayMs);
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.18 });

  sections.forEach((section) => observer.observe(section));
}

// Global translation dictionary
const i18nDictionary = {
  en: {
    signIn: "Sign In",
    heroKicker: "U-FILMS EXPERIENCE",
    heroTitle: "Watch Films Made by IAD Students",
    heroSub: "Feel every scene with a more immersive, modern streaming experience.",
    heroSub2: "Ready to watch? Enter your email to create or restart your membership.",
    getStarted: "Get Started",
    emailPlaceholder: "Email address",
    trendingNow: "Trending Now",
    reasonsTitle: "More Reasons to Join",
    faqTitle: "Frequently Asked Questions",
    proofKicker: "BUILT FOR STUDENT CREATORS",
    proofTitle: "A premium showcase for original IAD stories",
    proofBody: "Discover curated films, animations, and behind-the-scenes content in one cinematic home built for your school community.",
    chip1: "Originals",
    chip2: "Campus Premieres",
    chip3: "Creator Profiles",
    "Popular": "Popular",
    "Action": "Action",
    "Drama": "Drama",
    "Sci-Fi": "Sci-Fi",
    "Documentary": "Documentary",
    "My List": "My List",
    "Awarded": "Awarded",
    "Painting": "Painting",
    heroCopy: "A heartwarming adventure where strength, courage, and friendship grow in the heart of the forest.",
    Play: "Play",
    "See all": "See all"
  },
  fil: {
    signIn: "Mag Sign In",
    heroKicker: "U-FILMS EXPERIENCE",
    heroTitle: "Manood ng mga Pelikulang Gawa ng IAD Students",
    heroSub: "Damhin ang bawat eksena sa mas immersive at modernong streaming experience.",
    heroSub2: "Handa nang manood? Ilagay ang email para gumawa o ibalik ang membership mo.",
    getStarted: "Magsimula",
    emailPlaceholder: "Email address",
    trendingNow: "Trending Ngayon",
    reasonsTitle: "Higit Pang Dahilan Para Sumali",
    faqTitle: "Mga Madalas Itanong",
    proofKicker: "GINAWA PARA SA STUDENT CREATORS",
    proofTitle: "Premium na tahanan para sa original na IAD stories",
    proofBody: "Tumuklas ng curated films, animations, at behind-the-scenes content sa isang cinematic home para sa school community.",
    chip1: "Originals",
    chip2: "Campus Premieres",
    chip3: "Creator Profiles",
    "Popular": "Popular",
    "Action": "Aksyon",
    "Drama": "Drama",
    "Sci-Fi": "Sci-Fi",
    "Documentary": "Dokumentaryo",
    "My List": "Aking Listahan",
    "Awarded": "Mga Gantimpala",
    "Painting": "Pintura",
    heroCopy: "Isang nakakaw ng pusong adventure kung saan ang lakas, tapang, at pagkakaibigan ay lumalago sa puso ng kagubatan.",
    Play: "I-play",
    "See all": "Tingnan lahat"
  },
  es: {
    signIn: "Iniciar sesion",
    heroKicker: "EXPERIENCIA U-FILMS",
    heroTitle: "Mira Peliculas Hechas por Estudiantes de IAD",
    heroSub: "Siente cada escena con una experiencia de streaming mas inmersiva y moderna.",
    heroSub2: "Listo para ver? Ingresa tu correo para crear o reiniciar tu membresia.",
    getStarted: "Comenzar",
    emailPlaceholder: "Correo electronico",
    trendingNow: "Tendencias",
    reasonsTitle: "Mas Razones Para Unirte",
    faqTitle: "Preguntas Frecuentes",
    proofKicker: "HECHO PARA CREADORES ESTUDIANTILES",
    proofTitle: "Un escaparate premium para historias originales de IAD",
    proofBody: "Descubre peliculas, animaciones y contenido behind-the-scenes en un hogar cinematografico para tu comunidad escolar.",
    chip1: "Originales",
    chip2: "Estrenos del Campus",
    chip3: "Perfiles de Creadores",
    "Popular": "Popular",
    "Action": "Accion",
    "Drama": "Drama",
    "Sci-Fi": "Ciencia Ficcion",
    "Documentary": "Documental",
    "My List": "Mi Lista",
    "Awarded": "Premiados",
    "Painting": "Pintura",
    heroCopy: "Una aventura conmovedora donde la fuerza, el coraje y la amistad crecen en el corazón del bosque.",
    Play: "Reproducir",
    "See all": "Ver todo"
  }
};

// Global function to apply translations
function applyTranslations(lang) {
  const copy = i18nDictionary[lang] || i18nDictionary.en;
  
  // Translate all elements with data-i18n attribute
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (copy[key]) {
      el.textContent = copy[key];
    }
  });
  
  // Translate placeholders
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (copy[key]) el.setAttribute("placeholder", copy[key]);
  });
  
  // Translate dashboard row titles
  document.querySelectorAll(".row-head h2[data-i18n]").forEach((header) => {
    const key = header.dataset.i18n;
    if (copy[key]) {
      header.textContent = copy[key];
    }
  });
}

function wireLanguagePicker() {
  const langMenu = document.querySelector("[data-lang-menu]");
  const trigger = document.querySelector("[data-lang-trigger]");
  const dropdown = document.querySelector("[data-lang-dropdown]");
  const currentLabel = document.querySelector("[data-lang-current]");
  const options = Array.from(document.querySelectorAll("[data-lang-option]"));
  
  if (!langMenu || !trigger || !dropdown || !currentLabel || !options.length) {
    console.log("Language picker: Missing elements", { langMenu: !!langMenu, trigger: !!trigger, dropdown: !!dropdown, currentLabel: !!currentLabel, optionsLength: options.length });
    return;
  }

  const languageNames = {
    en: "English",
    fil: "Filipino",
    es: "Spanish"
  };


  const saved = localStorage.getItem("ufilmsLang") || "en";
  const initialLang = saved in i18nDictionary ? saved : "en";
  applyTranslations(initialLang);
  currentLabel.textContent = languageNames[initialLang] || languageNames.en;

  trigger.addEventListener("click", (event) => {
    console.log("Language trigger clicked");
    event.stopPropagation();
    // Always remove .hidden to force show
    dropdown.classList.remove("hidden");
    trigger.setAttribute("aria-expanded", "true");
    console.log("Dropdown class list after click:", dropdown.className);
  });

  options.forEach((option) => {
    option.addEventListener("click", () => {
      const lang = option.dataset.langOption || "en";
      localStorage.setItem("ufilmsLang", lang);
      applyTranslations(lang);
      currentLabel.textContent = languageNames[lang] || languageNames.en;
      dropdown.classList.add("hidden");
      trigger.setAttribute("aria-expanded", "false");
    });
  });

  document.addEventListener("click", (event) => {
    if (!langMenu.contains(event.target)) {
      dropdown.classList.add("hidden");
      trigger.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    dropdown.classList.add("hidden");
    trigger.setAttribute("aria-expanded", "false");
  });

  options.forEach((option) => {
    option.classList.toggle("active", option.dataset.langOption === initialLang);
    option.addEventListener("click", () => {
      options.forEach((btn) => btn.classList.remove("active"));
      option.classList.add("active");
    });
  });

  localStorage.setItem("ufilmsLang", options.some((option) => option.dataset.langOption === initialLang) ? initialLang : "en");
}

async function wirePlanPage() {
  const session = await requireAuth();
  if (!session) return;

  const cards = document.querySelectorAll(".plan-card");
  const billingButtons = document.querySelectorAll("[data-billing]");
  const continueBtn = document.querySelector("[data-plan-continue]");
  const msg = document.querySelector("[data-msg]");
  const billingCopy = document.querySelectorAll("[data-plan-billing-copy]");
  let selectedPlan = "";
  let selectedBilling = "monthly";

  const applyBilling = (billingMode) => {
    selectedBilling = billingMode === "yearly" ? "yearly" : "monthly";
    billingButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.billing === selectedBilling);
    });

    cards.forEach((card) => {
      const priceEl = card.querySelector("[data-plan-price]");
      const saveEl = card.querySelector("[data-plan-save]");
      const monthly = Number(card.dataset.monthly || "0");
      const yearly = Number(card.dataset.yearly || "0");
      const priceValue = selectedBilling === "yearly" ? card.dataset.yearly : card.dataset.monthly;
      if (priceEl && priceValue) {
        const start = Number(priceEl.textContent || priceValue);
        const end = Number(priceValue);
        const duration = 260;
        const startTime = performance.now();
        const tick = (time) => {
          const progress = Math.min(1, (time - startTime) / duration);
          const current = Math.round(start + (end - start) * progress);
          priceEl.textContent = String(current);
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
      if (saveEl) {
        if (selectedBilling === "yearly" && monthly > yearly) {
          const save = monthly - yearly;
          saveEl.textContent = `You save P${save}/month`;
          saveEl.classList.remove("hidden");
        } else {
          saveEl.textContent = "";
          saveEl.classList.add("hidden");
        }
      }
    });

    billingCopy.forEach((el) => {
      el.textContent = selectedBilling === "yearly" ? "Per month billed yearly" : "Per month";
    });
  };

  cards.forEach((card) => {
    const selectCard = () => {
      cards.forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      selectedPlan = card.dataset.plan;
    };
    card.addEventListener("click", selectCard);
    const pickBtn = card.querySelector(".plan-pick-btn");
    if (pickBtn) {
      pickBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        selectCard();
      });
    }
  });

  billingButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyBilling(btn.dataset.billing || "monthly");
    });
  });

  applyBilling("monthly");
  const recommended = document.querySelector(".plan-card.recommended");
  if (recommended) {
    recommended.classList.add("selected");
    selectedPlan = recommended.dataset.plan || "";
  }

  continueBtn.addEventListener("click", async () => {
    if (!selectedPlan) {
      msg.textContent = "Please choose a plan first.";
      return;
    }
    const fullPlanName = selectedBilling === "yearly" ? `${selectedPlan} (Yearly)` : `${selectedPlan} (Monthly)`;
    localStorage.setItem("selectedPlan", fullPlanName);
    localStorage.setItem("devSelectedPlan", fullPlanName);
    msg.textContent = "Saving your plan...";

    if (DISABLE_MAGIC_LINK) {
      msg.textContent = "Plan saved.";
      window.location.href = "dashboard.html";
      return;
    }

    const { error } = await supabaseClient.from("user_profiles").upsert(
      { user_id: session.user.id, email: session.user.email, plan: fullPlanName },
      { onConflict: "user_id" }
    );
    if (error) {
      msg.textContent = error.message;
      return;
    }
    window.location.href = "dashboard.html";
  });
}

function movieCardTemplate(movie) {
  const title = movie.title || "Untitled";
  const poster = resolvePoster(movie);
  const video = resolveVideoUrl(movie);
  const category = movie.category || "Popular";
  const inList = myListSet.has(title);
  return `
    <article class="movie" data-title="${title}" data-poster="${poster}" data-video="${video}">
      <img src="${poster}" alt="${title}">
      <div class="meta">
        <strong>${title}</strong>
        <div class="muted">${category}</div>
        <div class="movie-actions">
          <button class="mini-btn" data-action="play" data-title="${title}" data-poster="${poster}" data-video="${video}">Play</button>
          <button class="mini-btn ${inList ? "active" : ""}" data-action="toggle-list" data-title="${title}">
            ${inList ? "In My List" : "+ My List"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function hasValidPoster(film) {
  const poster = (film?.poster_url || "").trim();
  if (!poster) return false;
  if (poster.startsWith("pending://")) return false;
  return true;
}

function goWatch(title, poster, video = "") {
  const params = new URLSearchParams();
  params.set("title", title || "Featured");
  params.set("poster", poster || "");
  if (video) params.set("video", video);
  window.location.href = `watch.html?${params.toString()}`;
}

async function loadTrendingMovies() {
  const trendingGrid = document.querySelector("[data-trending-grid]");
  if (!trendingGrid) return;
  
  // Fetch movies from database (same as dashboard)
  let films = fallbackFilms;
  try {
    const { data, error } = await supabaseClient.from("films").select("title,category,poster_url,video_url,description").order("created_at", { ascending: false }).limit(60);
    if (!error && Array.isArray(data) && data.length) {
      films = data;
    }
  } catch (err) {
    console.error("Films fetch error:", err);
  }
  
  // Get Popular category movies (same as dashboard)
  const popularFilms = films.filter((film) => {
    const c = normalizeCategory(film?.category);
    return c.includes("movie") || c.includes("popular") || !c;
  }).slice(0, 10);
  
  // Render trending movies
  if (popularFilms.length === 0) {
    trendingGrid.innerHTML = "<p class='muted'>No trending movies available.</p>";
    return;
  }
  
  trendingGrid.innerHTML = popularFilms.map((film, index) => {
    const poster = resolvePoster(film);
    const video = resolveVideoUrl(film);
    const description = film.description || "No description available.";
    return `
      <article class="trend-item js-tilt-card trend-card-3d" data-title="${film.title}" data-poster="${poster}" data-video="${video}" data-description="${description.replace(/"/g, '&quot;')}">
        <div class="trend-item-wrapper">
          <img src="${poster}" alt="${film.title}">
          <div class="trend-overlay">
            <div class="trend-number">${index + 1}</div>
            <div class="trend-actions">
              <button class="action-btn" title="More Info" data-action="info" data-title="${film.title}" data-description="${description.replace(/"/g, '&quot;')}">
                <i class="bi bi-info-circle-fill"></i>
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join("");
  
  // Bind click events for info button
  trendingGrid.querySelectorAll("[data-action='info']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const title = btn.dataset.title || "";
      const description = btn.dataset.description || "No description available.";
      showMovieInfo(title, description);
    });
  });
  
  // Also allow clicking the card to show info
  trendingGrid.querySelectorAll(".trend-item").forEach((item) => {
    item.addEventListener("click", (e) => {
      if (e.target.closest("[data-action]")) return;
      const title = item.dataset.title || "";
      const description = item.dataset.description || "No description available.";
      showMovieInfo(title, description);
    });
  });
}

function showMovieInfo(title, description) {
  // Create a modal for movie info
  const existingModal = document.querySelector(".movie-info-modal");
  if (existingModal) existingModal.remove();
  
  const modal = document.createElement("div");
  modal.className = "movie-info-modal";
  modal.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-content">
      <button class="modal-close">&times;</button>
      <h2>${title}</h2>
      <p>${description}</p>
    </div>
  `;
  document.body.appendChild(modal);
  
  // Add styles
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
  `;
  
  const backdrop = modal.querySelector(".modal-backdrop");
  backdrop.style.cssText = `
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
  `;
  
  const content = modal.querySelector(".modal-content");
  content.style.cssText = `
    position: relative;
    background: #1a1a2e;
    padding: 30px;
    border-radius: 12px;
    max-width: 500px;
    width: 90%;
    color: white;
    box-shadow: 0 10px 40px rgba(0,0,0,0.5);
  `;
  
  const closeBtn = modal.querySelector(".modal-close");
  closeBtn.style.cssText = `
    position: absolute;
    top: 10px;
    right: 15px;
    background: none;
    border: none;
    color: white;
    font-size: 28px;
    cursor: pointer;
  `;
  
  const titleEl = content.querySelector("h2");
  titleEl.style.cssText = `
    margin: 0 0 15px 0;
    color: #e50914;
  `;
  
  const descEl = content.querySelector("p");
  descEl.style.cssText = `
    line-height: 1.6;
    color: #ccc;
  `;
  
  // Close handlers
  closeBtn.addEventListener("click", () => modal.remove());
  backdrop.addEventListener("click", () => modal.remove());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") modal.remove();
  });
}

function updateMyListStorage() {
  localStorage.setItem(currentMyListStorageKey, JSON.stringify([...myListSet]));
}

function renderSearchResults(films, container) {
  if (!container) return;
  container.innerHTML = "";
  films.slice(0, 36).forEach((film) => {
    const poster = resolvePoster(film);
    const video = resolveVideoUrl(film);
    container.insertAdjacentHTML("beforeend", `
      <article class="search-item" data-title="${film.title}" data-poster="${poster}" data-video="${video}">
        <img src="${poster}" alt="${film.title}">
        <p>${film.title}<br><span class="muted">${film.category || "Popular"}</span></p>
      </article>
    `);
  });
  container.querySelectorAll(".search-item").forEach((item) => {
    item.addEventListener("click", () => goWatch(item.dataset.title || "", item.dataset.poster || "", item.dataset.video || ""));
  });
}

async function getUserProfile(userId) {
  const { data } = await supabaseClient
    .from("user_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return data || null;
}

function bindMovieInteractions(scope = document) {
  scope.querySelectorAll("[data-action='play']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      goWatch(btn.dataset.title || "Featured", btn.dataset.poster || "", btn.dataset.video || "");
    });
  });

  scope.querySelectorAll("[data-action='toggle-list']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const title = btn.dataset.title || "";
      if (!title) return;
      if (myListSet.has(title)) {
        myListSet.delete(title);
        showToast(`"${title}" removed from My List`);
      } else {
        myListSet.add(title);
        showToast(`"${title}" added to My List`);
      }
      updateMyListStorage();
      renderRows(cachedFilms);
    });
  });

  scope.querySelectorAll(".movie").forEach((el) => {
    el.addEventListener("click", () => goWatch(el.dataset.title || "Featured", el.dataset.poster || "", el.dataset.video || ""));
  });
}

function renderRows(films) {
  const rows = Array.from(document.querySelectorAll("[data-row]"));
  rows.forEach((row) => { row.innerHTML = ""; });

  rows.forEach((row) => {
    const category = row.dataset.row;
    const rowCategory = normalizeCategory(category);
    let source = [];
    if (category === "My List") {
      source = films.filter((film) => myListSet.has(film.title || ""));
    } else {
      source = films.filter((film) => {
        const mapped = mapFilmToRowCategory(film);
        if (rowCategory === "awarded") return mapped === "awarded";
        if (rowCategory === "painting") return mapped === "painting";
        if (rowCategory === "popular") return mapped === "popular";
        if (rowCategory === "sci-fi") return mapped === "sci-fi";
        return mapped === rowCategory;
      });
    }
    if (!source.length && category !== "My List") source = films.slice(0, 8);
    source.forEach((film) => row.insertAdjacentHTML("beforeend", movieCardTemplate(film)));
  });

  bindMovieInteractions();
}

function wireDashboardNavigation() {
  const searchOverlay = document.querySelector("[data-search-overlay]");
  const searchInput = document.querySelector("[data-search-input-modal]");
  const searchCategory = document.querySelector("[data-search-category]");
  const searchResults = document.querySelector("[data-search-results]");
  const searchBtns = document.querySelectorAll("[data-search-btn]");
  const closeBtn = document.querySelector("[data-search-close]");
  const suggestBtns = document.querySelectorAll("[data-suggest]");
  const noticePanel = document.querySelector("[data-notice-panel]");
  const noticeBtn = document.querySelector("[data-notice-btn]");
  const noticeClose = document.querySelector("[data-notice-close]");
  const noticeRead = document.querySelector("[data-notice-read]");
  const noticeCount = document.querySelector("[data-notice-count]");
  const noticeItems = Array.from(document.querySelectorAll(".notice-item"));
  const noticeStorageKey = "ufilmsNoticeState";

  const getFilteredFilms = (query = "", forcedCategory = "") => {
    const q = query.trim().toLowerCase();
    const categoryFilter = (forcedCategory || searchCategory?.value || "").toLowerCase();
    return cachedFilms.filter((film) => {
      const t = (film.title || "").toLowerCase();
      const c = normalizeCategory(film.category);
      const categoryMatch = !categoryFilter || c.includes(categoryFilter) || (categoryFilter === "best films" && (c.includes("award") || t.includes("best")));
      const queryMatch = !q || t.includes(q) || c.includes(q);
      return categoryMatch && queryMatch;
    });
  };

  const openSearch = () => {
    if (!searchOverlay) return;
    searchOverlay.classList.remove("hidden");
    renderSearchResults(getFilteredFilms(searchInput?.value || ""), searchResults);
    searchInput?.focus();
  };
  const closeSearch = () => searchOverlay?.classList.add("hidden");

  searchBtns.forEach((btn) => btn.addEventListener("click", openSearch));
  closeBtn?.addEventListener("click", closeSearch);
  searchOverlay?.addEventListener("click", (e) => {
    if (e.target === searchOverlay) closeSearch();
  });
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      renderSearchResults(getFilteredFilms(searchInput.value), searchResults);
    });
  }
  if (searchCategory) {
    searchCategory.addEventListener("change", () => {
      renderSearchResults(getFilteredFilms(searchInput?.value || ""), searchResults);
    });
  }
  suggestBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const q = btn.dataset.suggest || "";
      if (searchInput) searchInput.value = "";
      if (searchCategory) searchCategory.value = q;
      renderSearchResults(getFilteredFilms("", q), searchResults);
    });
  });

  if (noticeBtn && noticePanel) {
    noticeBtn.addEventListener("click", () => {
      noticePanel.classList.toggle("hidden");
    });
  }
  if (noticeClose && noticePanel) {
    noticeClose.addEventListener("click", () => noticePanel.classList.add("hidden"));
  }
  if (noticeRead) {
    noticeRead.addEventListener("click", () => {
      noticeItems.forEach((item) => item.classList.add("notice-read"));
      if (noticeCount) noticeCount.textContent = "0";
      localStorage.setItem(noticeStorageKey, "read");
    });
  }
  if (localStorage.getItem(noticeStorageKey) === "read") {
    noticeItems.forEach((item) => item.classList.add("notice-read"));
    if (noticeCount) noticeCount.textContent = "0";
  }
  const profileBtn = document.querySelector("[data-profile-btn]");
  if (profileBtn) profileBtn.addEventListener("click", () => { window.location.href = "account.html"; });

  document.querySelectorAll("[data-row-left], [data-row-right]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const category = btn.dataset.rowLeft || btn.dataset.rowRight;
      const row = document.querySelector(`[data-row="${category}"]`);
      if (!row) return;
      const amount = btn.dataset.rowRight ? 560 : -560;
      row.scrollBy({ left: amount, behavior: "smooth" });
    });
  });
}

function wireContentFilters(view) {
  const input = document.querySelector("[data-content-filter-input]");
  const sortSelect = document.querySelector("[data-content-filter-sort]");
  if (!input && !sortSelect) return;

  const rowName = view === "paintings"
    ? "Painting"
    : view === "awarded"
      ? "Awarded"
      : "My List";

  const row = document.querySelector(`[data-row="${rowName}"]`);
  if (!row) return;

  const applyFilter = () => {
    const query = (input?.value || "").trim().toLowerCase();
    const sortMode = sortSelect?.value || "default";
    const cards = Array.from(row.querySelectorAll(".movie"));

    cards.forEach((card) => {
      const title = (card.dataset.title || "").toLowerCase();
      const show = !query || title.includes(query);
      card.classList.toggle("hidden-by-filter", !show);
    });

    const visibleCards = cards.filter((card) => !card.classList.contains("hidden-by-filter"));
    if (sortMode === "az" || sortMode === "za") {
      visibleCards
        .sort((a, b) => {
          const at = (a.dataset.title || "").toLowerCase();
          const bt = (b.dataset.title || "").toLowerCase();
          return sortMode === "az" ? at.localeCompare(bt) : bt.localeCompare(at);
        })
        .forEach((card) => row.appendChild(card));
    }
  };

  input?.addEventListener("input", applyFilter);
  sortSelect?.addEventListener("change", applyFilter);
  applyFilter();
}

function syncNavAvatarForUser(session) {
  if (!session?.user) return;
  const avatarImageKey = `profileAvatar:${session.user.email || session.user.id}`;
  const savedAvatar = localStorage.getItem(avatarImageKey);
  if (!savedAvatar) return;
  document.querySelectorAll("[data-nav-avatar]").forEach((img) => {
    img.src = savedAvatar;
  });
}

async function wireContentPage() {
  const session = await requireAuth();
  if (!session) return;
  await syncProfilesFromDb(session);
  loadProfileContext(session);
  syncNavAvatarForUser(session);
  const view = document.body.dataset.view || "home";

  const userEmailTop = document.querySelector("[data-user-email-top]");
  if (userEmailTop) userEmailTop.textContent = session.user.email || "Account";

  let films = fallbackFilms;
  const { data, error } = await supabaseClient.from("films").select("*").order("created_at", { ascending: false }).limit(60);
  if (error) {
    console.error("Films fetch error:", error.message);
  } else if (Array.isArray(data) && data.length) {
    films = data;
  }

  cachedFilms = films;
  const featured = document.querySelector("[data-watch-featured]");
  const gentleFilm = cachedFilms.find((film) => (film.title || "").toLowerCase() === "gentle giant");
  if (featured && gentleFilm) {
    featured.dataset.title = gentleFilm.title || "Gentle Giant";
    featured.dataset.poster = resolvePoster(gentleFilm);
    featured.dataset.video = resolveVideoUrl(gentleFilm);
    const titleEl = featured.querySelector("h1");
    const copyEl = featured.querySelector(".hero-copy");
    if (titleEl) titleEl.textContent = gentleFilm.title || "Gentle Giant";
    if (copyEl && gentleFilm.description) copyEl.textContent = gentleFilm.description;
  }
  if (featured) {
    const featuredPoster = gentleFilm ? resolvePoster(gentleFilm) : (featured.dataset.poster || "Images/Gentle.png");
    featured.style.background = `linear-gradient(100deg, rgba(6,10,24,.62), rgba(8,11,26,.32), rgba(9,11,18,.72)), url("${featuredPoster}") center top / cover no-repeat`;
  }
  renderRows(cachedFilms);
  wireDashboardNavigation();
  wireContentFilters(view);

  // Re-apply language translation after content loads
  const savedLang = localStorage.getItem("ufilmsLang") || "en";
  applyTranslations(savedLang);

  if (view === "paintings") {
    const target = document.querySelector('[data-row="Painting"]');
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  if (view === "awarded") {
    const target = document.querySelector('[data-row="Awarded"]');
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  if (view === "mylist") {
    const target = document.querySelector('[data-row="My List"]');
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Featured hero click - only data-watch-featured triggers watch page
  document.querySelectorAll("[data-watch-featured]").forEach((el) => {
    el.addEventListener("click", () => {
      const title = document.querySelector("[data-watch-featured]")?.dataset.title || "Featured";
      const poster = document.querySelector("[data-watch-featured]")?.dataset.poster || "";
      const video = document.querySelector("[data-watch-featured]")?.dataset.video || "";
      goWatch(title, poster, video);
    });
  });

  const heroMyListBtn = document.querySelector(".btn-mylist");
  if (heroMyListBtn) {
    // Initialize button state based on whether title is in My List
    const featuredTitle = document.querySelector("[data-watch-featured]")?.dataset.title || "Gentle Giant";
    if (myListSet.has(featuredTitle)) {
      heroMyListBtn.classList.add("in-list");
      heroMyListBtn.innerHTML = '<i class="bi bi-check2"></i> In My List';
    }
    
    heroMyListBtn.addEventListener("click", (e) => {
      e.stopPropagation(); // Prevent bubbling to hero section
      const title = document.querySelector("[data-watch-featured]")?.dataset.title || "Featured";
      if (myListSet.has(title)) {
        myListSet.delete(title);
        heroMyListBtn.classList.remove("in-list");
        heroMyListBtn.innerHTML = '<i class="bi bi-plus-lg"></i> My List';
        showToast(`"${title}" removed from My List`);
      } else {
        myListSet.add(title);
        heroMyListBtn.classList.add("in-list");
        heroMyListBtn.innerHTML = '<i class="bi bi-check2"></i> In My List';
        // Show toast message
        showToast(`"${title}" added to My List`);
      }
      updateMyListStorage();
      renderRows(cachedFilms);
    });
  }

  const signOutBtn = document.querySelector("[data-signout]");
  if (signOutBtn) {
    signOutBtn.addEventListener("click", async () => {
      await supabaseClient.auth.signOut();
      window.location.href = "home.html";
    });
  }
}

async function wireAccountPage() {
  const session = await requireAuth();
  if (!session) return;
  await syncProfilesFromDb(session);
  const { profiles } = loadProfileContext(session);
  syncNavAvatarForUser(session);
  
  // Wire notice panel for account page
  wireDashboardNavigation();

  const profile = DISABLE_MAGIC_LINK ? null : await getUserProfile(session.user.id);
  const emailEl = document.querySelector("[data-account-email]");
  const planEl = document.querySelector("[data-account-plan]");
  const planCopyEl = document.querySelector("[data-account-plan-copy]");
  const createdEl = document.querySelector("[data-account-created]");
  const lastSigninEl = document.querySelector("[data-account-last-signin]");
  const myListGrid = document.querySelector("[data-account-mylist]");
  const profileNameInput = document.querySelector("[data-profile-name-input]");
  const profileNameSave = document.querySelector("[data-profile-name-save]");
  const profileNameMsg = document.querySelector("[data-profile-name-msg]");
  const profileAvatar = document.querySelector("[data-profile-avatar]");
  const profileAvatarImg = document.querySelector("[data-profile-avatar-img]");
  const avatarChoices = Array.from(document.querySelectorAll("[data-avatar-choice]"));
  const themeButtons = document.querySelectorAll("[data-avatar-theme]");
  const billingCycleEl = document.querySelector("[data-account-billing-cycle]");
  const qualityEl = document.querySelector("[data-account-quality]");
  const nextBillingEl = document.querySelector("[data-account-next-billing]");
  const securityEmailStatus = document.querySelector("[data-security-email-status]");
  const securityAlertsStatus = document.querySelector("[data-security-login-alert]");
  const securityToggleEmail = document.querySelector("[data-security-toggle-email]");
  const securityToggleAlerts = document.querySelector("[data-security-toggle-alerts]");
  const deviceItems = document.querySelectorAll("[data-device-item]");
  const profileSwitcher = document.querySelector("[data-profile-switcher]");
  const profileCreateInput = document.querySelector("[data-profile-create-input]");
  const profileCreateBtn = document.querySelector("[data-profile-create-btn]");
  const activeProfileLabel = document.querySelector("[data-active-profile-label]");
  const autoplayLabel = document.querySelector("[data-profile-setting-autoplay]");
  const languageLabel = document.querySelector("[data-profile-setting-language]");
  const toggleAutoplayBtn = document.querySelector("[data-setting-toggle-autoplay]");
  const cycleLanguageBtn = document.querySelector("[data-setting-cycle-language]");

  // Always use the active profile for overview
  const activeProfileId = localStorage.getItem(getActiveProfileStorageKey(currentUserKey)) || profiles[0]?.id || "default";
  const activeProfile = profiles.find((p) => p.id === activeProfileId) || profiles[0];
  const themePool = ["theme-1", "theme-2", "theme-3", "theme-4", "theme-5"];
  const avatarThemeKey = `profileTheme:${currentUserKey}:${activeProfileId}`;
  const avatarImageKey = `profileAvatar:${currentUserKey}:${activeProfileId}`;
  const profileSettingsKey = `profileSettings:${currentUserKey}:${activeProfileId}`;
  const savedTheme = localStorage.getItem(avatarThemeKey) || themePool[Math.floor(Math.random() * themePool.length)];
  if (!localStorage.getItem(avatarThemeKey)) localStorage.setItem(avatarThemeKey, savedTheme);
  const savedAvatar = localStorage.getItem(avatarImageKey) || activeProfile.avatar || "Images/batman.jpeg";
  const profileSettings = JSON.parse(localStorage.getItem(profileSettingsKey) || "{\"autoplay\":true,\"language\":\"English\"}");
  if (profileNameInput) profileNameInput.value = activeProfile.name || "Profile";
  if (profileAvatar) {
    profileAvatar.classList.remove("theme-1", "theme-2", "theme-3", "theme-4", "theme-5");
    profileAvatar.classList.add(savedTheme);
  }
  if (profileAvatarImg) profileAvatarImg.src = savedAvatar;
  avatarChoices.forEach((btn) => {
    btn.classList.toggle("is-active", (btn.dataset.avatarChoice || "") === savedAvatar);
  });

  if (activeProfileLabel) {
    const currentProfile = profiles.find((p) => p.id === activeProfileId);
    activeProfileLabel.textContent = currentProfile?.name || "Main Profile";
  }
  if (autoplayLabel) autoplayLabel.textContent = profileSettings.autoplay ? "On" : "Off";
  if (languageLabel) languageLabel.textContent = profileSettings.language || "English";
  toggleAutoplayBtn?.addEventListener("click", () => {
    profileSettings.autoplay = !profileSettings.autoplay;
    localStorage.setItem(profileSettingsKey, JSON.stringify(profileSettings));
    if (autoplayLabel) autoplayLabel.textContent = profileSettings.autoplay ? "On" : "Off";
  });
  cycleLanguageBtn?.addEventListener("click", () => {
    const langs = [
      { code: "en", name: "English" },
      { code: "fil", name: "Filipino" },
      { code: "es", name: "Spanish" }
    ];
    const currentLang = profileSettings.language || "English";
    const idx = langs.findIndex(l => l.name === currentLang);
    const nextLang = langs[(idx + 1) % langs.length];
    profileSettings.language = nextLang.name;
    localStorage.setItem(profileSettingsKey, JSON.stringify(profileSettings));
    if (languageLabel) languageLabel.textContent = nextLang.name;
    // Sync with main language picker
    localStorage.setItem("ufilmsLang", nextLang.code);
    applyTranslations(nextLang.code);
    // Update the main language picker's current label
    const mainCurrentLabel = document.querySelector("[data-lang-current]");
    if (mainCurrentLabel) mainCurrentLabel.textContent = nextLang.name;
  });

  const renderProfileSwitcher = () => {
    if (!profileSwitcher) return;
    const currentProfiles = getProfiles(currentUserKey);
    profileSwitcher.innerHTML = currentProfiles.map((p, index) => `
      <div class="profile-switch-item ${p.id === activeProfileId ? "is-active" : ""}" data-switch-profile="${p.id}">
        <img src="${p.avatar || "Images/batman.jpeg"}" alt="${p.name}">
        ${index === 0 ? '<span class="main-badge">Main</span>' : ''}
        <button class="delete-profile-btn" data-delete-profile="${p.id}" title="Delete profile">&times;</button>
      </div>
    `).join("");
    profileSwitcher.querySelectorAll("[data-switch-profile]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        if (e.target.closest("[data-delete-profile]")) return;
        const id = btn.dataset.switchProfile;
        localStorage.setItem(getActiveProfileStorageKey(currentUserKey), id || "default");
        try {
          await supabaseClient.from("user_profiles_profiles").update({ is_active: false }).eq("user_id", session.user.id);
          await supabaseClient.from("user_profiles_profiles").update({ is_active: true }).eq("user_id", session.user.id).eq("id", id || "");
        } catch (_err) {}
        window.location.reload();
      });
    });
    
    // Delete profile handler
    profileSwitcher.querySelectorAll("[data-delete-profile]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const idToDelete = btn.dataset.deleteProfile;
        if (idToDelete === "default") {
          showToast("Cannot delete the main profile");
          return;
        }
        if (!confirm("Are you sure you want to delete this profile?")) return;
        
        const currentProfiles = getProfiles(currentUserKey);
        const filteredProfiles = currentProfiles.filter(p => p.id !== idToDelete);
        saveProfiles(currentUserKey, filteredProfiles);
        
        // If deleting active profile, switch to default
        const activeId = localStorage.getItem(getActiveProfileStorageKey(currentUserKey));
        if (activeId === idToDelete) {
          localStorage.setItem(getActiveProfileStorageKey(currentUserKey), "default");
        }
        
        showToast("Profile deleted");
        renderProfileSwitcher();
      });
    });
  };
  renderProfileSwitcher();
  profileCreateBtn?.addEventListener("click", async () => {
    const name = (profileCreateInput?.value || "").trim();
    if (!name) return;
    const currentProfiles = getProfiles(currentUserKey);
    const newProfile = { id: `p-${Date.now()}`, name, avatar: savedAvatar };
    currentProfiles.push(newProfile);
    saveProfiles(currentUserKey, currentProfiles);
    try {
      await supabaseClient.from("user_profiles_profiles").insert({
        id: newProfile.id,
        user_id: session.user.id,
        name: newProfile.name,
        avatar_url: newProfile.avatar,
        is_active: true
      });
      await supabaseClient.from("user_profiles_profiles").update({ is_active: false }).eq("user_id", session.user.id).neq("id", newProfile.id);
    } catch (_err) {}
    localStorage.setItem(getActiveProfileStorageKey(currentUserKey), newProfile.id);
    window.location.reload();
  });
  themeButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.avatarTheme === savedTheme);
  });

  if (profileNameSave && profileNameInput) {
    profileNameSave.addEventListener("click", async () => {
      const value = profileNameInput.value.trim();
      if (!value) {
        if (profileNameMsg) profileNameMsg.textContent = "Profile name cannot be empty.";
        return;
      }
      // Update the active profile's name and avatar in the array
      const currentProfiles = getProfiles(currentUserKey);
      const activeProfileId = localStorage.getItem(getActiveProfileStorageKey(currentUserKey)) || "default";
      const profileIndex = currentProfiles.findIndex(p => p.id === activeProfileId);
      if (profileIndex !== -1) {
        currentProfiles[profileIndex].name = value;
        currentProfiles[profileIndex].avatar = selectedAvatar;
        saveProfiles(currentUserKey, currentProfiles);
        if (profileNameInput) profileNameInput.value = value;
        if (profileAvatarImg) profileAvatarImg.src = selectedAvatar;
        if (profileNameMsg) profileNameMsg.textContent = "Profile name and avatar saved.";
        localStorage.setItem(avatarImageKey, selectedAvatar);
        // Also update the nav avatar key for sidebar sync
        const navAvatarKey = `profileAvatar:${session.user.email || session.user.id}`;
        localStorage.setItem(navAvatarKey, selectedAvatar);
        // Update sidebar avatars immediately
        document.querySelectorAll("[data-nav-avatar]").forEach((img) => {
          img.src = selectedAvatar;
        });
        renderProfileSwitcher();
        
        // Refresh comments section to show new avatar in all comments
        if (typeof refreshComments === 'function') {
          try { refreshComments(); } catch {}
        } else if (typeof loadComments === 'function') {
          try { loadComments(); } catch {}
        }
      }
      // Optional DB save when real auth is enabled.
      if (!DISABLE_MAGIC_LINK) {
        try {
          await supabaseClient.from("user_profiles").upsert(
            { user_id: session.user.id, email: session.user.email, name: value },
            { onConflict: "user_id" }
          );
        } catch (_err) {
          // Local save still works even if DB schema is not updated yet.
        }
      }
    });
  }

  // Track selected avatar but only update visually and in storage on Save
  let selectedAvatar = savedAvatar;
  avatarChoices.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedAvatar = btn.dataset.avatarChoice || "Images/batman.jpeg";
      avatarChoices.forEach((b) => b.classList.toggle("is-active", b === btn));
      if (profileNameMsg) profileNameMsg.textContent = "Avatar selected. Click Save to apply.";
    });
  });

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const theme = btn.dataset.avatarTheme || "theme-1";
      localStorage.setItem(avatarThemeKey, theme);
      if (profileAvatar) {
        profileAvatar.classList.remove("theme-1", "theme-2", "theme-3", "theme-4", "theme-5");
        profileAvatar.classList.add(theme);
      }
      themeButtons.forEach((b) => b.classList.toggle("active", b === btn));
      if (profileNameMsg) profileNameMsg.textContent = "Avatar theme updated.";
    });
  });

  avatarChoices.forEach((btn) => {
    btn.addEventListener("click", () => {
      const picked = btn.dataset.avatarChoice || "Images/batman.jpeg";
      localStorage.setItem(avatarImageKey, picked);
      if (profileAvatarImg) profileAvatarImg.src = picked;
      avatarChoices.forEach((b) => b.classList.toggle("is-active", b === btn));
      // Update the avatar in the active profile object
      const currentProfiles = getProfiles(currentUserKey);
      const activeProfileId = localStorage.getItem(getActiveProfileStorageKey(currentUserKey)) || "default";
      const profileIndex = currentProfiles.findIndex(p => p.id === activeProfileId);
      if (profileIndex !== -1) {
        currentProfiles[profileIndex].avatar = picked;
        saveProfiles(currentUserKey, currentProfiles);
        renderProfileSwitcher();
      }
      // Also update the nav avatar key for sidebar sync
      const navAvatarKey = `profileAvatar:${session.user.email || session.user.id}`;
      localStorage.setItem(navAvatarKey, picked);
      // Update sidebar avatars immediately
      document.querySelectorAll("[data-nav-avatar]").forEach((img) => {
        img.src = picked;
      });
      if (profileNameMsg) profileNameMsg.textContent = "Avatar updated.";

      // --- NEW: Reload comments if on a comment-enabled page ---
      const page = getPage();
      if (page === "watch" || page === "dashboard" || page === "content") {
        if (typeof loadComments === "function") {
          setTimeout(() => { try { loadComments(); } catch {} }, 200);
        } else if (typeof refreshComments === "function") {
          setTimeout(() => { try { refreshComments(); } catch {} }, 200);
        }
      }
    });
  });
  if (emailEl) emailEl.textContent = session.user.email || "-";
  const planText = profile?.plan || localStorage.getItem("devSelectedPlan") || "No plan selected";
  const lowerPlan = planText.toLowerCase();
  const billingCycle = lowerPlan.includes("yearly") ? "Yearly" : "Monthly";
  const quality = lowerPlan.includes("premium") ? "4K + HDR" : lowerPlan.includes("standard") ? "1080p Full HD" : lowerPlan.includes("basic") ? "720p HD" : "480p";
  if (planEl) planEl.textContent = planText;
  if (planCopyEl) planCopyEl.textContent = planText;
  if (billingCycleEl) billingCycleEl.textContent = billingCycle;
  if (qualityEl) qualityEl.textContent = quality;
  if (nextBillingEl) {
    const date = new Date();
    date.setDate(date.getDate() + 28);
    nextBillingEl.textContent = date.toLocaleDateString();
  }
  if (createdEl) createdEl.textContent = session.user.created_at ? new Date(session.user.created_at).toLocaleDateString() : "-";
  if (lastSigninEl) lastSigninEl.textContent = new Date().toLocaleString();

  let emailVerificationOn = true;
  let loginAlertsOn = true;
  const updateSecurityLabels = () => {
    if (securityEmailStatus) securityEmailStatus.textContent = emailVerificationOn ? "Enabled" : "Disabled";
    if (securityAlertsStatus) securityAlertsStatus.textContent = `Status: ${loginAlertsOn ? "On" : "Off"}`;
  };
  updateSecurityLabels();
  if (securityToggleEmail) {
    securityToggleEmail.addEventListener("click", () => {
      emailVerificationOn = !emailVerificationOn;
      updateSecurityLabels();
    });
  }
  if (securityToggleAlerts) {
    securityToggleAlerts.addEventListener("click", () => {
      loginAlertsOn = !loginAlertsOn;
      updateSecurityLabels();
    });
  }

  const { data: films } = await supabaseClient.from("films").select("title,category,poster_url").limit(200);
  const sourceFilms = films?.length ? films : fallbackFilms;
  if (myListGrid) {
    myListGrid.innerHTML = "";
    const picked = sourceFilms.filter((film) => myListSet.has(film.title || ""));
    if (!picked.length) {
      myListGrid.innerHTML = "<p class='muted'>No titles in your My List yet.</p>";
    } else {
      picked.forEach((film) => {
        const poster = resolvePoster(film);
        const video = resolveVideoUrl(film);
        myListGrid.insertAdjacentHTML("beforeend", `
          <article class="mylist-item" data-title="${film.title}" data-poster="${poster}" data-video="${video}">
            <img src="${poster}" alt="${film.title}">
            <p>${film.title}</p>
          </article>
        `);
      });
      myListGrid.querySelectorAll(".mylist-item").forEach((item) => {
        item.addEventListener("click", () => goWatch(item.dataset.title || "", item.dataset.poster || "", item.dataset.video || ""));
      });
    }
  }

  const tabButtons = document.querySelectorAll("[data-account-tab]");
  const tabPanels = document.querySelectorAll("[data-tab-panel]");
  const activateTab = (tab) => {
    tabButtons.forEach((b) => b.classList.toggle("active", b.dataset.accountTab === tab));
    tabPanels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.tabPanel !== tab);
    });
  };

  const hashTab = window.location.hash.replace("#", "");
  if (hashTab && [...tabButtons].some((b) => b.dataset.accountTab === hashTab)) {
    activateTab(hashTab);
  } else {
    activateTab("overview");
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.accountTab;
      activateTab(tab);
      window.location.hash = tab;
    });
  });

  document.querySelectorAll("[data-account-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.accountAction;
      if (action === "change-plan") activateTab("membership");
      if (action === "manage-devices") activateTab("devices");
      if (action === "signout-other") alert("All other devices were signed out (demo action).");
      if (action === "refresh-devices") {
        deviceItems.forEach((item, idx) => {
          const state = item.querySelector(".device-state");
          if (!state) return;
          state.textContent = idx === 0 ? "Active now" : "Synced just now";
        });
      }
    });
  });

  const signOutBtn = document.querySelector("[data-signout]");
  if (signOutBtn) {
    signOutBtn.addEventListener("click", async () => {
      await supabaseClient.auth.signOut();
      window.location.href = "home.html";
    });
  }
}

async function wireWatchPage() {
  const session = await requireAuth();
  if (!session) return;
  await syncProfilesFromDb(session);
  loadProfileContext(session);

  const params = new URLSearchParams(window.location.search);
  const title = params.get("title") || "Featured Film";
  const titleNormalized = title.toLowerCase().trim(); // Normalize title for consistent DB operations
  const poster = params.get("poster") || "https://images.unsplash.com/photo-1489599099827-2e6bad219ff7?w=900";
  const videoFromParams = params.get("video") || "";
  const titleEl = document.querySelector("[data-watch-title]");
  const titleMainEl = document.querySelector("[data-watch-title-main]");
  const videoEl = document.querySelector("[data-watch-video]");
  const sourceEl = videoEl?.querySelector("source");
  const thumbEl = document.querySelector("[data-watch-thumb]");
  const descEl = document.querySelector("[data-watch-description]");
  const genreEl = document.querySelector("[data-watch-genre]");
  const releaseEl = document.querySelector("[data-watch-release]");
  const durationEl = document.querySelector("[data-watch-duration]");
  const ratingEl = document.querySelector("[data-watch-rating]");
  const titleLinkEl = document.querySelector("[data-watch-title-link]");
  const titleLink2El = document.querySelector("[data-watch-title-link-2]");
  const similarGrid = document.querySelector("[data-similar-grid]");
  const watermarkBox = document.querySelector("[data-watermark-overlay]");
  const playMainBtn = document.querySelector("[data-play-main]");
  const playerFrame = document.querySelector(".player-frame");
  const settingsBtn = document.querySelector("[data-player-settings-btn]");
  const settingsMenu = document.querySelector("[data-player-settings-menu]");
  const speedSelect = document.querySelector("[data-player-speed]");
  if (titleEl) titleEl.textContent = title;
  if (titleMainEl) titleMainEl.textContent = title;
  if (videoEl) videoEl.poster = poster;
  if (sourceEl && videoFromParams) {
    sourceEl.src = videoFromParams;
    videoEl.load();
  }
  if (thumbEl) thumbEl.src = poster;
  if (descEl) descEl.textContent = `${title} drops you into a high-stakes world of conflict, loyalty, and cinematic twists.`;
  if (genreEl) genreEl.textContent = "Loading...";
  if (releaseEl) releaseEl.textContent = "2026-04-01";
  if (durationEl) durationEl.textContent = "1h 55m";
  if (ratingEl) ratingEl.textContent = "0.0";
  if (titleLinkEl) titleLinkEl.textContent = title;
  if (titleLink2El) titleLink2El.textContent = title;

  if (playMainBtn && videoEl) {
    playMainBtn.addEventListener("click", async () => {
      try { await videoEl.play(); } catch (_err) {}
    });
  }

  settingsBtn?.addEventListener("click", () => settingsMenu?.classList.toggle("hidden"));
  
  speedSelect?.addEventListener("change", () => {
    if (videoEl) videoEl.playbackRate = Number(speedSelect.value || "1");
  });

  const shareButtons = document.querySelectorAll("[data-share]");
  shareButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const shareUrl = window.location.href;
      const shareText = `Watch ${title} on U-FILMS`;
      if (navigator.share) {
        try {
          await navigator.share({ title, text: shareText, url: shareUrl });
          return;
        } catch (_err) {}
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        alert("Link copied to clipboard.");
      } catch (_err) {
        alert("Share link: " + shareUrl);
      }
    });
  });

  const voteButtons = document.querySelectorAll("[data-vote]");
  voteButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const voteType = btn.dataset.vote;
      const isLike = voteType === "like";
      const activeClass = isLike ? "active-like" : "active-dislike";
      const otherActiveClass = isLike ? "active-dislike" : "active-like";
      
      // Check if this button is already active
      const isCurrentlyActive = btn.classList.contains(activeClass);
      
      // Remove both active states first
      voteButtons.forEach((b) => b.classList.remove("active-like", "active-dislike"));
      
      // If it wasn't already active, activate it; otherwise toggle off (undo)
      if (!isCurrentlyActive) {
        btn.classList.add(activeClass);
      }
    });
  });

  // My List button on watch page
  const watchMyListBtn = document.querySelector(".watch-main .btn-mylist");
  if (watchMyListBtn) {
    // Initialize button state based on whether title is in My List
    if (myListSet.has(title)) {
      watchMyListBtn.classList.add("in-list");
      watchMyListBtn.innerHTML = '<i class="bi bi-check2"></i> In My List';
    }
    
    watchMyListBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (myListSet.has(title)) {
        myListSet.delete(title);
        watchMyListBtn.classList.remove("in-list");
        watchMyListBtn.innerHTML = '<i class="bi bi-plus-lg"></i> My List';
        showToast(`"${title}" removed from My List`);
      } else {
        myListSet.add(title);
        watchMyListBtn.classList.add("in-list");
        watchMyListBtn.innerHTML = '<i class="bi bi-check2"></i> In My List';
        showToast(`"${title}" added to My List`);
      }
      updateMyListStorage();
    });
  }

  if (watermarkBox) {
    watermarkBox.style.opacity = "0.42";
  }

  // Anti-crop deterrent: slowly move watermark between corners.
  if (watermarkBox) {
    const watermarkPositions = [
      { top: "auto", right: "3%", bottom: "4%", left: "auto" },
      { top: "4%", right: "3%", bottom: "auto", left: "auto" },
      { top: "auto", right: "auto", bottom: "4%", left: "3%" },
      { top: "5%", right: "auto", bottom: "auto", left: "3%" }
    ];
    let watermarkIndex = 0;
    const moveWatermark = () => {
      watermarkIndex = (watermarkIndex + 1) % watermarkPositions.length;
      const pos = watermarkPositions[watermarkIndex];
      watermarkBox.style.top = pos.top;
      watermarkBox.style.right = pos.right;
      watermarkBox.style.bottom = pos.bottom;
      watermarkBox.style.left = pos.left;
    };
    const watermarkTimer = window.setInterval(moveWatermark, 4500);
    window.addEventListener("beforeunload", () => window.clearInterval(watermarkTimer), { once: true });
  }

  // Fullscreen handling removed - was causing "API can only be initiated by a user gesture" error

  // No intrusive recording prompt popups.

  if (!cachedFilms.length) {
    const { data } = await supabaseClient.from("films").select("*").order("created_at", { ascending: false }).limit(30);
    if (Array.isArray(data) && data.length) cachedFilms = data;
  }
  const sourceFilms = cachedFilms.length ? cachedFilms : fallbackFilms;
  const filmKey = title;
  const currentFilm = sourceFilms.find((film) => (film.title || "").toLowerCase() === filmKey.toLowerCase());
  if (genreEl) genreEl.textContent = currentFilm?.category || currentFilm?.genre || "Uncategorized";
  if (releaseEl && currentFilm?.release_year) releaseEl.textContent = String(currentFilm.release_year);

  const profileName = (getProfiles(currentUserKey).find((p) => p.id === activeProfileId)?.name) || "Main Profile";
  try {
    const { data: reactionRows } = await supabaseClient.from("film_reactions").select("reaction_type").eq("film_title", filmKey);
    const likes = (reactionRows || []).filter((r) => (r.reaction_type || "") === "like").length;
    const dislikes = (reactionRows || []).filter((r) => (r.reaction_type || "") === "dislike").length;
    const total = likes + dislikes;
    const score = total ? ((likes / total) * 10).toFixed(1) : "0.0";
    if (ratingEl) ratingEl.textContent = score;
  } catch (_err) {}

  voteButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const reactionType = btn.dataset.vote || "like";
      try {
        await supabaseClient.from("film_reactions").insert({
          film_title: filmKey,
          reaction_type: reactionType,
          account_name: session.user.email || "account",
          profile_name: profileName
        });
      } catch (_err) {}
    });
  });

  if (similarGrid) {
    similarGrid.innerHTML = "";
    sourceFilms
      .filter((film) => (film.title || "") !== title)
      .slice(0, 6)
      .forEach((film) => {
        const posterUrl = resolvePoster(film);
        const videoUrl = resolveVideoUrl(film);
        similarGrid.insertAdjacentHTML("beforeend", `
          <article class="similar-card" data-title="${film.title}" data-poster="${posterUrl}" data-video="${videoUrl}">
            <img src="${posterUrl}" alt="${film.title}">
            <div class="similar-info">
              <h4>${film.title}</h4>
              <p class="muted">${film.category || "Popular"}</p>
            </div>
          </article>
        `);
      });
    similarGrid.querySelectorAll(".similar-card").forEach((card) => {
      card.addEventListener("click", () => goWatch(card.dataset.title || "", card.dataset.poster || "", card.dataset.video || ""));
    });
  }

  // === COMMENTS SECTION ===
  const commentsSection = document.querySelector("[data-comments-section]");
  const commentForm = document.querySelector("[data-comment-form]");
  const commentTextarea = document.querySelector("[data-comment-textarea]");
  const commentsList = document.querySelector("[data-comments-list]");
  const commentCount = document.querySelector("[data-comment-count]");
  const commentUserAvatar = document.querySelector("[data-comment-user-avatar]");
  
  // Reply form elements
  const replyFormWrapper = document.querySelector("[data-reply-form-wrapper]");
  const replyForm = document.querySelector("[data-reply-form]");
  const replyTextarea = document.querySelector("[data-reply-textarea]");
  const replyUserAvatar = document.querySelector("[data-reply-user-avatar]");
  const replyToName = document.querySelector("[data-reply-to-name]");
  const cancelReplyBtn = document.querySelector("[data-cancel-reply]");

  // Edit form elements
  const editFormWrapper = document.querySelector("[data-edit-form-wrapper]");
  const editForm = document.querySelector("[data-edit-form]");
  const editTextarea = document.querySelector("[data-edit-textarea]");
  const editUserAvatar = document.querySelector("[data-edit-user-avatar]");
  const cancelEditBtn = document.querySelector("[data-cancel-edit]");

  // Load user's avatar for main comment form
  const profiles = getProfiles(currentUserKey);
  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  if (commentUserAvatar && activeProfile?.avatar) {
    commentUserAvatar.src = activeProfile.avatar;
  }
  if (replyUserAvatar && activeProfile?.avatar) {
    replyUserAvatar.src = activeProfile.avatar;
  }
  if (editUserAvatar && activeProfile?.avatar) {
    editUserAvatar.src = activeProfile.avatar;
  }

  // Fetch and display comments for this film
  async function loadComments() {
    if (!commentsList) return;
    try {
      console.log("Loading comments for film:", titleNormalized);
      
      // Use case-insensitive search for film_title
      const { data: comments, error } = await supabaseClient
        .from("film_comments")
        .select("*")
        .ilike("film_title", titleNormalized)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error loading comments:", error);
        throw error;
      }

      console.log("Loaded comments:", comments);

      if (commentCount) {
        commentCount.textContent = `(${comments?.length || 0})`;
      }

      if (!comments || comments.length === 0) {
        commentsList.innerHTML = '<p class="no-comments">No comments yet. Be the first to comment!</p>';
        return;
      }

      const currentUserEmail = session?.user?.email || localStorage.getItem("devSession") ? JSON.parse(localStorage.getItem("devSession") || "{}")?.user?.email : null;
      // Get current user ID for ownership check - use null in dev mode, user.id in real auth
      const currentUserId = DISABLE_MAGIC_LINK ? null : session?.user?.id;
      const isOwnComment = (comment) => {
        // Check user_id first (null in dev mode), then fallback to user_email for ownership
        if (comment.user_id === currentUserId) return true;
        if (comment.user_email === currentUserEmail) return true;
        return false;
      };

      // Helper to get avatar for a comment - always use current avatar for current user
      const getAvatarForComment = (comment) => {
        const currentUserEmail = session?.user?.email || "";
        const commentEmail = comment.user_email || "";
        
        // If this comment belongs to the current logged-in user, always use current avatar
        if (commentEmail.toLowerCase() === currentUserEmail.toLowerCase()) {
          const userKey = currentUserEmail.replace('@', '_at_').toLowerCase();
          const activeId = localStorage.getItem(getActiveProfileStorageKey(userKey));
          const avatarImageKey = `profileAvatar:${userKey}:${activeId}`;
          const currentAvatar = localStorage.getItem(avatarImageKey);
          if (currentAvatar) return currentAvatar;
          
          // Try profiles
          const profiles = getProfiles(userKey);
          const activeProfile = profiles.find((p) => p.id === activeId);
          if (activeProfile?.avatar) return activeProfile.avatar;
        }
        
        // For other users, use the avatar saved with the comment (from user_avatar field)
        if (comment.user_avatar) {
          return comment.user_avatar;
        }
        
        // Fallback to default avatar
        return "Images/batman.jpeg";
      };

      const mainComments = comments.filter(c => !c.reply_to);
      const replies = comments.filter(c => c.reply_to);

      commentsList.innerHTML = mainComments.map((comment) => {
        const date = new Date(comment.created_at).toLocaleDateString("en-US", {
          year: "numeric", month: "short", day: "numeric"
        });
        const isOwner = isOwnComment(comment);
        const commentAvatar = getAvatarForComment(comment);

        const commentReplies = replies.filter(r => r.reply_to === comment.id);

        return `
          <article class="comment-item" data-comment-id="${comment.id}">
            <img class="comment-avatar" src="${commentAvatar}" alt="${comment.profile_name || comment.user_name || "User"}">
            <div class="comment-content">
              <div class="comment-header">
                <span class="comment-author">${comment.profile_name || comment.user_name || "Anonymous"}</span>
                <span class="comment-date">${date}</span>
                <div class="comment-actions" style="margin-left: auto; display: flex; gap: 8px;">
                  ${isOwner ? `
                    <button class="comment-edit-btn" data-edit-comment="${comment.id}" style="background: none; border: none; color: #888; cursor: pointer; padding: 4px 8px; border-radius: 4px; transition: all 0.2s;"><i class="bi bi-pencil"></i></button>
                    <button class="comment-delete-btn" data-delete-comment="${comment.id}" style="background: none; border: none; color: #e50914; cursor: pointer; padding: 4px 8px; border-radius: 4px; transition: all 0.2s;"><i class="bi bi-trash"></i></button>
                  ` : ''}
                  ${!isOwner ? `<button class="comment-reply-btn" data-reply-to="${comment.id}" data-reply-name="${comment.profile_name || comment.user_name || 'User'}" style="background: #e50914; border: none; color: white; cursor: pointer; padding: 4px 12px; border-radius: 4px; font-size: 12px; font-weight: 600;"><i class="bi bi-reply"></i> Reply</button>` : ''}
                </div>
              </div>
              <p class="comment-text" id="comment-text-${comment.id}">${escapeHtml(comment.comment_text || '')}</p>
              ${commentReplies.length > 0 ? `
                <div class="comment-replies" style="margin-top: 12px; padding-left: 20px; border-left: 2px solid #e50914;">
                  ${commentReplies.map(reply => {
                    const replyDate = new Date(reply.created_at).toLocaleDateString("en-US", {
                      year: "numeric", month: "short", day: "numeric"
                    });
                    const replyIsOwner = isOwnComment(reply);
                    const replyAvatar = getAvatarForComment(reply);
                    return `
                      <article class="comment-item reply-item" data-comment-id="${reply.id}" style="margin-top: 8px; padding: 8px 0;">
                        <img class="comment-avatar" src="${replyAvatar}" alt="${reply.profile_name || reply.user_name || "User"}" style="width: 28px; height: 28px; border-radius: 50%; object-fit: cover;">
                        <div class="comment-content">
                          <div class="comment-header">
                            <span class="comment-author">${reply.profile_name || reply.user_name || "Anonymous"}</span>
                            <span class="comment-date">${replyDate}</span>
                            <div class="comment-actions" style="margin-left: auto; display: flex; gap: 8px;">
                              ${replyIsOwner ? `
                                <button class="comment-edit-btn" data-edit-comment="${reply.id}" style="background: none; border: none; color: #888; cursor: pointer; padding: 4px 8px; border-radius: 4px;"><i class="bi bi-pencil"></i></button>
                                <button class="comment-delete-btn" data-delete-comment="${reply.id}" style="background: none; border: none; color: #e50914; cursor: pointer; padding: 4px 8px; border-radius: 4px;"><i class="bi bi-trash"></i></button>
                              ` : ''}
                            </div>
                          </div>
                          <p class="comment-text" id="comment-text-${reply.id}">${escapeHtml(reply.comment_text || '')}</p>
                        </div>
                      </article>
                    `;
                  }).join('')}
                </div>
              ` : ''}
            </div>
          </article>
        `;
      }).join("");
      // Wire up edit, delete, and reply buttons after rendering
      // Edit - show edit form instead of filling main textarea
      commentsList.querySelectorAll('.comment-edit-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const commentId = btn.getAttribute('data-edit-comment');
          const commentTextElem = document.getElementById('comment-text-' + commentId);
          if (commentTextElem && editTextarea) {
            // Show edit form
            if (editFormWrapper) {
              editFormWrapper.style.display = 'block';
              editFormWrapper.classList.remove('hidden');
            }
            editTextarea.value = commentTextElem.textContent;
            editTextarea.dataset.editingId = commentId;
            editTextarea.focus();
            
            // Hide reply form if open
            if (replyFormWrapper) {
              replyFormWrapper.style.display = 'none';
              replyFormWrapper.classList.add('hidden');
            }
          }
        });
      });
      // Delete
      commentsList.querySelectorAll('.comment-delete-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const commentId = btn.getAttribute('data-delete-comment');
          if (confirm('Delete this comment?')) {
            try {
              await deleteComment(commentId);
              showToast('Comment deleted');
              loadComments();
            } catch (err) {
              showToast('Error deleting comment');
            }
          }
        });
      });
      // Reply - show reply form instead of filling main textarea
      commentsList.querySelectorAll('.comment-reply-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const commentId = btn.getAttribute('data-reply-to');
          const replyName = btn.getAttribute('data-reply-name');
          
          // Show reply form
          if (replyFormWrapper) {
            replyFormWrapper.style.display = 'block';
            replyFormWrapper.classList.remove('hidden');
          }
          if (replyToName) {
            replyToName.textContent = replyName;
          }
          if (replyTextarea) {
            replyTextarea.value = '';
            replyTextarea.dataset.replyTo = commentId;
            replyTextarea.focus();
          }
          
          // Clear main textarea reply state
          if (commentTextarea) {
            delete commentTextarea.dataset.replyTo;
          }
        });
      });
    } catch (err) {
      console.error("Error loading comments:", err.message);
    }
  }

  // Handle new comment submission
  if (commentForm) {
    commentForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const commentText = (commentTextarea?.value || "").trim();
      if (!commentText) {
        alert("Please write a comment first.");
        return;
      }

      try {
        // Get current user properly (supports both real Supabase auth and dev session)
        const user = await getCurrentUser();
        if (!user) {
          alert("Please log in to comment.");
          return;
        }

        // Get active profile for avatar and name
        const profiles = getProfiles(currentUserKey);
        const activeProfile = profiles.find((p) => p.id === activeProfileId);
        const profileName = activeProfile?.name || user.email.split('@')[0];
        const profileAvatar = activeProfile?.avatar || "Images/avatar-boy.svg";

// In dev mode, use email as userId (string) for ownership check; in prod mode, use UUID
        const userId = DISABLE_MAGIC_LINK ? null : user.id;

        // Check if this is a reply
        const replyTo = commentTextarea?.dataset?.replyTo || null;


        // Prevent posting reply as main comment
        const mentionMatch = commentText.match(/^@(\w+)/);
        if (!replyTo && mentionMatch) {
          alert("You can only use @mention as a reply to a comment. Click 'Reply' on a comment to use this feature.");
          return;
        }
        if (replyTo && !commentText.replace(/^@\w+/, '').trim()) {
          alert("Please write a reply message.");
          return;
        }

        // If replyTo is set, only allow as reply
        if (replyTo) {
          const { data: insertData, error: insertError } = await supabaseClient.from("film_comments").insert({
            film_title: titleNormalized,
            user_id: userId,
            user_email: user.email,
            account_name: profileName,
            profile_name: profileName,
            user_avatar: activeProfile?.avatar || "Images/batman.jpeg",
            comment_text: commentText,
            reply_to: replyTo
          });
          
          if (insertError) {
            console.error("Comment insert error:", insertError);
            throw new Error(insertError.message);
          }
          console.log("Comment posted successfully:", insertData);
        } else {
          // Only allow as main comment if not a reply and does not start with @mention
          const { data: insertData, error: insertError } = await supabaseClient.from("film_comments").insert({
            film_title: titleNormalized,
            user_id: userId,
            user_email: user.email,
            account_name: profileName,
            profile_name: profileName,
            user_avatar: activeProfile?.avatar || "Images/batman.jpeg",
            comment_text: commentText,
            reply_to: null
          });
          
          if (insertError) {
            console.error("Comment insert error:", insertError);
            throw new Error(insertError.message);
          }
          console.log("Comment posted successfully:", insertData);
        }

        commentTextarea.value = "";
        if (commentTextarea.dataset.replyTo) {
          delete commentTextarea.dataset.replyTo;
        }
        showToast('Comment posted!');
        // Add small delay to ensure data is committed to database
        setTimeout(() => {
          loadComments();
        }, 500);
      } catch (err) {
        alert("Failed to post comment: " + err.message);
        console.error("Full error:", err);
      }
    });
  }

  // Handle reply form submission
  if (replyForm) {
    replyForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const replyText = (replyTextarea?.value || "").trim();
      if (!replyText) {
        alert("Please write a reply first.");
        return;
      }

      try {
        const user = await getCurrentUser();
        if (!user) {
          alert("Please log in to reply.");
          return;
        }

        const profiles = getProfiles(currentUserKey);
        const activeProfile = profiles.find((p) => p.id === activeProfileId);
        const profileName = activeProfile?.name || user.email.split('@')[0];
        const userId = DISABLE_MAGIC_LINK ? null : user.id;
        const replyTo = replyTextarea?.dataset?.replyTo || null;

        if (!replyTo) {
          alert("No comment selected for reply.");
          return;
        }

        const { data: insertData, error: insertError } = await supabaseClient.from("film_comments").insert({
          film_title: titleNormalized,
          user_id: userId,
          user_email: user.email,
          account_name: profileName,
          profile_name: profileName,
          user_avatar: activeProfile?.avatar || "Images/batman.jpeg",
          comment_text: replyText,
          reply_to: replyTo
        });

        // Only show error if there's a real error, not just empty data
        if (insertError) {
          console.error("Reply insert error:", insertError);
          throw new Error(insertError.message);
        }
        console.log("Reply posted successfully:", insertData);

        // Clear and hide reply form
        replyTextarea.value = "";
        delete replyTextarea.dataset.replyTo;
        if (replyFormWrapper) {
          replyFormWrapper.style.display = 'none';
          replyFormWrapper.classList.add('hidden');
        }
        
        showToast('Reply posted!');
        // Add small delay to ensure data is committed to database
        setTimeout(() => {
          loadComments();
        }, 500);
      } catch (err) {
        alert("Failed to post reply: " + err.message);
        console.error("Full error:", err);
      }
    });

    // Cancel reply button
    cancelReplyBtn?.addEventListener('click', () => {
      if (replyTextarea) {
        replyTextarea.value = "";
        delete replyTextarea.dataset.replyTo;
      }
      if (replyFormWrapper) {
        replyFormWrapper.style.display = 'none';
        replyFormWrapper.classList.add('hidden');
      }
    });
  }

  // Handle edit form submission
  if (editForm) {
    editForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editText = (editTextarea?.value || "").trim();
      if (!editText) {
        alert("Please write a comment first.");
        return;
      }

      try {
        const user = await getCurrentUser();
        if (!user) {
          alert("Please log in to edit.");
          return;
        }

        const editingId = editTextarea?.dataset?.editingId || null;
        if (!editingId) {
          alert("No comment selected for editing.");
          return;
        }

        await updateComment(editingId, editText);

        // Clear and hide edit form
        editTextarea.value = "";
        delete editTextarea.dataset.editingId;
        if (editFormWrapper) {
          editFormWrapper.style.display = 'none';
          editFormWrapper.classList.add('hidden');
        }
        
        showToast('Comment updated!');
        loadComments();
      } catch (err) {
        alert("Failed to update comment: " + err.message);
      }
    });

    // Cancel edit button
    cancelEditBtn?.addEventListener('click', () => {
      if (editTextarea) {
        editTextarea.value = "";
        delete editTextarea.dataset.editingId;
      }
      if (editFormWrapper) {
        editFormWrapper.style.display = 'none';
        editFormWrapper.classList.add('hidden');
      }
    });
  }

  // Initial load
  loadComments();
}

function wireCommonButtons() {
  const infoBtn = document.querySelector(".btn-info");
  if (infoBtn) {
    infoBtn.addEventListener("click", (e) => {
      e.stopPropagation(); // Prevent click from bubbling to hero section
      const page = getPage();
      let title = "Movie Info";
      let description = "No description available.";
      
      if (page === "watch") {
        // Watch page - get from data attributes
        title = document.querySelector("[data-watch-title-main]")?.textContent || "Movie Info";
        description = document.querySelector("[data-watch-description]")?.textContent || "No description available.";
      } else if (page === "dashboard" || page === "home" || page === "content") {
        // Dashboard/Home page - get from featured hero
        const featured = document.querySelector("[data-watch-featured]");
        if (featured) {
          title = featured.dataset.title || "Movie Info";
          // Try to get description from hero-copy element
          const heroCopy = featured.querySelector(".hero-copy");
          if (heroCopy) {
            description = heroCopy.textContent || "No description available.";
          }
        }
      }
      
      showMovieInfo(title, description);
    });
  }
  const navItems = document.querySelectorAll(".nav-item");
  navItems.forEach((item) => item.addEventListener("click", () => {
    navItems.forEach((x) => x.classList.remove("active"));
    item.classList.add("active");
  }));
}

document.addEventListener("DOMContentLoaded", async () => {
  wireAuthForms();
  wireFaq();
  wireCommonButtons();
  wireLanguagePicker();
  const page = getPage();
  if (page === "home") {
    wireHome3D();
    wireCursorGlow();
    wireHomeThreeScene();
    wireSectionMotion();
    // Load trending movies from database (same as dashboard)
    await loadTrendingMovies();
  }
  if (page === "verify") wireVerifyPage();
  if (page === "plan") await wirePlanPage();
  if (page === "content") await wireContentPage();
  if (page === "watch") {
    await wireWatchPage();
  }
  if (page === "account") await wireAccountPage();
});

// --- COMMENT SYSTEM LOGIC ---
// Define getCurrentUser globally BEFORE wireWatchPage runs
window.getCurrentUser = async function getCurrentUser() {
  // Try real Supabase auth first
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (user) return user;
  
  // Fall back to dev session for development
  if (DISABLE_MAGIC_LINK) {
    const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
    if (devSession?.user) {
      return devSession.user;
    }
  }
  return null;
}

function getCurrentFilmTitle() {
  const url = new URL(window.location.href);
  return url.searchParams.get("title") || document.querySelector('[data-watch-title-main]')?.textContent?.trim() || "Unknown";
}

// Helper function to make direct API calls to Supabase
async function supabaseFetch(endpoint, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
  const headers = {
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': options.prefer || 'return=minimal',
    ...options.headers
  };
  
  const response = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(error);
  }
  
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return response.json();
  }
  return null;
}

async function fetchComments(filmTitle) {
  try {
    const data = await supabaseFetch(
      `film_comments?film_title=eq.${encodeURIComponent(filmTitle)}&order=created_at.desc`,
      { method: 'GET' }
    );
    return data || [];
  } catch (err) {
    console.error('Fetch comments error:', err);
    return [];
  }
}

async function postComment(filmTitle, commentText, replyTo = null) {
  // Try real Supabase auth first
  let { data: { user } } = await supabaseClient.auth.getUser();
  
  // Fall back to dev session for development
  if (!user && DISABLE_MAGIC_LINK) {
    const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
    if (devSession?.user) {
      user = devSession.user;
    }
  }
  
  if (!user) throw new Error('You must be logged in to comment.');
  
  // Get active profile for name - ALWAYS use profile name, never email
  const userKey = user.email.replace('@', '_at_').toLowerCase();
  const profiles = getProfiles(userKey);
  const activeProfileId = localStorage.getItem(getActiveProfileStorageKey(userKey));
  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const profileName = activeProfile?.name || user.email.split('@')[0];
  
  // Use null for user_id in dev mode to avoid UUID error
  const userId = DISABLE_MAGIC_LINK ? null : user.id;
  
  // Get current avatar
  const avatarImageKey = `profileAvatar:${userKey}:${activeProfileId}`;
  const currentAvatar = localStorage.getItem(avatarImageKey) || activeProfile?.avatar || "Images/batman.jpeg";
  
  try {
    const { data, error } = await supabaseClient.from("film_comments").insert({
      film_title: filmTitle,
      user_id: userId,
      user_email: user.email,
      account_name: profileName,
      profile_name: profileName,
      user_avatar: currentAvatar,
      comment_text: commentText,
      reply_to: replyTo
    });
    
    // Only throw error if there's an actual error, not just empty data
    if (error) {
      console.error('Post comment error:', error);
      throw new Error(error.message);
    }
  } catch (err) {
    // Re-throw if it's our custom error, otherwise suppress minor errors
    if (err.message && err.message.includes('Post comment error')) {
      throw err;
    }
    // Don't throw for other errors - comment might have posted successfully
    console.log('Comment submission attempted:', err.message);
  }
}

async function updateComment(commentId, newText) {
  // Try real Supabase auth first
  let { data: { user } } = await supabaseClient.auth.getUser();
  
  // Fall back to dev session for development
  if (!user && DISABLE_MAGIC_LINK) {
    const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
    if (devSession?.user) {
      user = devSession.user;
    }
  }
  
  if (!user) throw new Error('You must be logged in to comment.');
  
  try {
    await supabaseFetch(`film_comments?id=eq.${commentId}`, {
      method: 'PATCH',
      body: { comment_text: newText }
    });
  } catch (err) {
    console.error('Update comment error:', err);
    throw new Error(err.message);
  }
}

async function deleteComment(commentId) {
  // Try real Supabase auth first
  let { data: { user } } = await supabaseClient.auth.getUser();
  
  // Fall back to dev session for development
  if (!user && DISABLE_MAGIC_LINK) {
    const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
    if (devSession?.user) {
      user = devSession.user;
    }
  }
  
  if (!user) throw new Error('You must be logged in to comment.');
  
  try {
    await supabaseFetch(`film_comments?id=eq.${commentId}`, {
      method: 'DELETE'
    });
  } catch (err) {
    console.error('Delete comment error:', err);
    throw new Error(err.message);
  }
}

// Helper function to get avatar for any user based on their email
function getAvatarByUserEmail(userEmail, commentData = null) {
  if (!userEmail) return "Images/batman.jpeg";
  
  // Get current logged-in user's email
  let currentUserEmail = "";
  try {
    const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
    currentUserEmail = devSession?.user?.email || "";
  } catch {}
  
  // If this comment belongs to the current logged-in user, ALWAYS use current avatar
  if (userEmail.toLowerCase() === currentUserEmail.toLowerCase()) {
    const userKey = userEmail.replace('@', '_at_').toLowerCase();
    const activeId = localStorage.getItem(getActiveProfileStorageKey(userKey));
    const avatarImageKey = `profileAvatar:${userKey}:${activeId}`;
    const currentAvatar = localStorage.getItem(avatarImageKey);
    if (currentAvatar) return currentAvatar;
    
    // Try profiles
    const profiles = getProfiles(userKey);
    const activeProfile = profiles.find((p) => p.id === activeId);
    if (activeProfile?.avatar) return activeProfile.avatar;
  }
  
  // For other users, use the avatar saved with the comment (user_avatar field)
  if (commentData?.user_avatar) {
    return commentData.user_avatar;
  }
  
  // Fallback to default avatar
  return "Images/batman.jpeg";
}

function renderComments(comments, currentUserId) {
  const list = document.querySelector('[data-comments-list]');
  const count = document.querySelector('[data-comment-count]');
  if (!list) return;
  list.innerHTML = '';
  if (count) count.textContent = `(${comments.length})`;
  if (comments.length === 0) {
    list.innerHTML = '<div class="muted">No comments yet. Be the first!</div>';
    return;
  }
  comments.forEach(comment => {
    const isOwn = comment.user_id === currentUserId;
    // Get dynamic avatar based on user's email - pass comment to get user_avatar if available
    const userEmail = comment.user_email || comment.user_id;
    const avatarUrl = getAvatarByUserEmail(userEmail, comment);
    const item = document.createElement('div');
    item.className = 'comment-item';
    item.style.cssText = 'padding: 15px; border-bottom: 1px solid #333;';
    item.innerHTML = `
      <div class="comment-header" style="display: flex; align-items: center; gap: 10px; margin-bottom: 8px;">
        <img src="${avatarUrl}" class="comment-avatar" alt="avatar" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover;">
        <span class="comment-user" style="font-weight: bold; color: #e50914;">${escapeHtml(comment.profile_name || comment.user_name || comment.user_email || 'User')}</span>
        <span class="comment-date" style="color: #888; font-size: 12px;">${new Date(comment.created_at).toLocaleString()}</span>
        ${isOwn ? `<button class="comment-edit-btn" data-edit-id="${comment.id}" style="background: none; border: none; color: #888; cursor: pointer; margin-left: auto;"><i class="bi bi-pencil"></i></button>
        <button class="comment-delete-btn" data-delete-id="${comment.id}" style="background: none; border: none; color: #888; cursor: pointer;"><i class="bi bi-trash"></i></button>` : ''}
      </div>
      <div class="comment-body" data-comment-body="${comment.id}" style="color: #ccc; line-height: 1.5;">${escapeHtml(comment.comment_text || '')}</div>
    `;
    list.appendChild(item);
  });
}

function wireCommentsSection() {
  const form = document.querySelector('[data-comment-form]');
  const textarea = document.querySelector('[data-comment-textarea]');
  const list = document.querySelector('[data-comments-list]');
  
  // Edit form elements
  const editFormWrapper = document.querySelector("[data-edit-form-wrapper]");
  const editForm = document.querySelector("[data-edit-form]");
  const editTextarea = document.querySelector("[data-edit-textarea]");
  const cancelEditBtn = document.querySelector("[data-cancel-edit]");
  
  if (!form || !textarea || !list) {
    console.log('Comment elements not found');
    return;
  }
  let editingId = null;

  // Helper to get current user (supports both real Supabase auth and dev session)
  window.getCurrentUser = async function getCurrentUser() {
    // Try real Supabase auth first
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (user) return user;
    
    // Fall back to dev session for development
    if (DISABLE_MAGIC_LINK) {
      const devSession = JSON.parse(localStorage.getItem("devSession") || "null");
      if (devSession?.user) {
        return devSession.user;
      }
    }
    return null;
  }

  async function refreshComments() {
    const user = await getCurrentUser();
    const filmTitle = getCurrentFilmTitle();
    const comments = await fetchComments(filmTitle);
    renderComments(comments, user?.id);
    // Wire edit/delete buttons
    list.querySelectorAll('.comment-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => startEdit(btn.dataset.editId));
    });
    list.querySelectorAll('.comment-delete-btn').forEach(btn => {
      btn.addEventListener('click', () => handleDelete(btn.dataset.deleteId));
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const text = textarea.value.trim();
    if (!text) return;
    
    const user = await getCurrentUser();
    if (!user) {
      showToast('Please log in to comment');
      return;
    }
    
    try {
      const filmTitle = getCurrentFilmTitle();
      await postComment(filmTitle, text);
      textarea.value = '';
      showToast('Comment posted!');
      refreshComments();
    } catch (err) {
      showToast('Error posting comment: ' + err.message);
    }
  }

  function startEdit(commentId) {
    const body = list.querySelector(`[data-comment-body="${commentId}"]`);
    if (!body) return;
    editingId = commentId;
    
    // Show edit form instead of filling main textarea
    if (editFormWrapper) {
      editFormWrapper.style.display = 'block';
      editFormWrapper.classList.remove('hidden');
    }
    if (editTextarea) {
      editTextarea.value = body.textContent;
      editTextarea.dataset.editingId = commentId;
      editTextarea.focus();
    }
  }

  async function handleDelete(commentId) {
    if (!confirm('Delete this comment?')) return;
    try {
      await deleteComment(commentId);
      showToast('Comment deleted');
      refreshComments();
    } catch (err) {
      showToast('Error deleting comment');
    }
  }

  // Handle edit form submission
  if (editForm) {
    editForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editText = (editTextarea?.value || "").trim();
      if (!editText) {
        alert("Please write a comment first.");
        return;
      }

      try {
        const user = await getCurrentUser();
        if (!user) {
          alert("Please log in to edit.");
          return;
        }

        const editingId = editTextarea?.dataset?.editingId || null;
        if (!editingId) {
          alert("No comment selected for editing.");
          return;
        }

        await updateComment(editingId, editText);

        // Clear and hide edit form
        editTextarea.value = "";
        delete editTextarea.dataset.editingId;
        if (editFormWrapper) {
          editFormWrapper.style.display = 'none';
          editFormWrapper.classList.add('hidden');
        }
        
        showToast('Comment updated!');
        refreshComments();
      } catch (err) {
        alert("Failed to update comment: " + err.message);
      }
    });

    // Cancel edit button
    cancelEditBtn?.addEventListener('click', () => {
      if (editTextarea) {
        editTextarea.value = "";
        delete editTextarea.dataset.editingId;
      }
      if (editFormWrapper) {
        editFormWrapper.style.display = 'none';
        editFormWrapper.classList.add('hidden');
      }
    });
  }

  form.addEventListener('submit', handleSubmit);
  refreshComments();
}

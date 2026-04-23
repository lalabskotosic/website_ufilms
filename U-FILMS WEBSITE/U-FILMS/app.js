const SUPABASE_URL = "https://wtfrvnrikjmbmiyljtec.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind0ZnJ2bnJpa2ptYm1peWxqdGVjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUwMzExODQsImV4cCI6MjA5MDYwNzE4NH0.wFZqLC6iKdniaMkxdrbG6BaMfJsQhRHTNqkmN-3i-AI";
const DISABLE_MAGIC_LINK = true; // TEMP: avoids email rate limits during development

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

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
  const userKey = getUserKey(session);
  try {
    const { data, error } = await supabaseClient
      .from("user_profiles_profiles")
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

function wireLanguagePicker() {
  const langMenu = document.querySelector("[data-lang-menu]");
  const trigger = document.querySelector("[data-lang-trigger]");
  const dropdown = document.querySelector("[data-lang-dropdown]");
  const currentLabel = document.querySelector("[data-lang-current]");
  const options = Array.from(document.querySelectorAll("[data-lang-option]"));
  if (!langMenu || !trigger || !dropdown || !currentLabel || !options.length) return;

  const dictionary = {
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
      chip3: "Creator Profiles"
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
      chip3: "Creator Profiles"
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
      chip3: "Perfiles de Creadores"
    }
  };

  const languageNames = {
    en: "English",
    fil: "Filipino",
    es: "Spanish"
  };

  const applyLanguage = (lang) => {
    const copy = dictionary[lang] || dictionary.en;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      if (copy[key]) el.textContent = copy[key];
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      if (copy[key]) el.setAttribute("placeholder", copy[key]);
    });
    currentLabel.textContent = languageNames[lang] || languageNames.en;
  };

  const saved = localStorage.getItem("ufilmsLang") || "en";
  const initialLang = saved in dictionary ? saved : "en";
  applyLanguage(initialLang);

  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    dropdown.classList.toggle("hidden");
    trigger.setAttribute("aria-expanded", String(!dropdown.classList.contains("hidden")));
  });

  options.forEach((option) => {
    option.addEventListener("click", () => {
      const lang = option.dataset.langOption || "en";
      localStorage.setItem("ufilmsLang", lang);
      applyLanguage(lang);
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
      if (myListSet.has(title)) myListSet.delete(title);
      else myListSet.add(title);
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

  document.querySelectorAll("[data-watch-featured], .btn-play").forEach((el) => {
    el.addEventListener("click", () => {
      const title = document.querySelector("[data-watch-featured]")?.dataset.title || "Featured";
      const poster = document.querySelector("[data-watch-featured]")?.dataset.poster || "";
      const video = document.querySelector("[data-watch-featured]")?.dataset.video || "";
      goWatch(title, poster, video);
    });
  });

  const heroMyListBtn = document.querySelector(".btn-mylist");
  if (heroMyListBtn) {
    heroMyListBtn.addEventListener("click", () => {
      const title = document.querySelector("[data-watch-featured]")?.dataset.title || "Featured";
      if (myListSet.has(title)) myListSet.delete(title);
      else myListSet.add(title);
      updateMyListStorage();
      heroMyListBtn.innerHTML = myListSet.has(title) ? '<i class="bi bi-check2"></i> In My List' : '<i class="bi bi-plus-lg"></i> My List';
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

  const profileNameKey = `profileName:${session.user.email || session.user.id}`;
  const avatarThemeKey = `profileTheme:${session.user.email || session.user.id}`;
  const avatarImageKey = `profileAvatar:${session.user.email || session.user.id}`;
  const profileSettingsKey = `profileSettings:${currentUserKey}:${activeProfileId}`;
  const savedProfileName = localStorage.getItem(profileNameKey) || profile?.name || session.user.email?.split("@")[0] || "Profile";
  const themePool = ["theme-1", "theme-2", "theme-3", "theme-4", "theme-5"];
  const existingTheme = localStorage.getItem(avatarThemeKey);
  const savedTheme = existingTheme || themePool[Math.floor(Math.random() * themePool.length)];
  if (!existingTheme) localStorage.setItem(avatarThemeKey, savedTheme);

  const savedAvatar = localStorage.getItem(avatarImageKey) || "Images/batman.jpeg";
  const profileSettings = JSON.parse(localStorage.getItem(profileSettingsKey) || "{\"autoplay\":true,\"language\":\"English\"}");
  if (profileNameInput) profileNameInput.value = savedProfileName;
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
    const langs = ["English", "Filipino", "Spanish"];
    const idx = langs.indexOf(profileSettings.language || "English");
    profileSettings.language = langs[(idx + 1) % langs.length];
    localStorage.setItem(profileSettingsKey, JSON.stringify(profileSettings));
    if (languageLabel) languageLabel.textContent = profileSettings.language;
  });

  const renderProfileSwitcher = () => {
    if (!profileSwitcher) return;
    const currentProfiles = getProfiles(currentUserKey);
    profileSwitcher.innerHTML = currentProfiles.map((p) => `
      <button class="avatar-choice ${p.id === activeProfileId ? "is-active" : ""}" data-switch-profile="${p.id}" title="${p.name}">
        <img src="${p.avatar || "Images/batman.jpeg"}" alt="${p.name}">
      </button>
    `).join("");
    profileSwitcher.querySelectorAll("[data-switch-profile]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.switchProfile;
        localStorage.setItem(getActiveProfileStorageKey(currentUserKey), id || "default");
        try {
          await supabaseClient.from("user_profiles_profiles").update({ is_active: false }).eq("user_id", session.user.id);
          await supabaseClient.from("user_profiles_profiles").update({ is_active: true }).eq("user_id", session.user.id).eq("id", id || "");
        } catch (_err) {}
        window.location.reload();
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
      localStorage.setItem(profileNameKey, value);
      if (profileNameMsg) profileNameMsg.textContent = "Profile name saved.";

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
      if (profileNameMsg) profileNameMsg.textContent = "Avatar updated.";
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
      voteButtons.forEach((b) => b.classList.remove("active-like", "active-dislike"));
      if (btn.dataset.vote === "like") btn.classList.add("active-like");
      if (btn.dataset.vote === "dislike") btn.classList.add("active-dislike");
    });
  });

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

  videoEl?.addEventListener("dblclick", async () => {
    if (playerFrame?.requestFullscreen) {
      try { await playerFrame.requestFullscreen(); } catch (_err) {}
    }
  });

  const forceFrameFullscreen = async () => {
    if (!playerFrame || !videoEl) return;
    const fullEl = document.fullscreenElement;
    if (fullEl === videoEl && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
        if (playerFrame.requestFullscreen) await playerFrame.requestFullscreen();
      } catch (_err) {}
    }
  };
  document.addEventListener("fullscreenchange", forceFrameFullscreen);
  document.addEventListener("webkitfullscreenchange", forceFrameFullscreen);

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
}

function wireCommonButtons() {
  const infoBtn = document.querySelector(".btn-info");
  if (infoBtn) {
    infoBtn.addEventListener("click", () => alert("Title info: Skyline Protocol (Action/Thriller)."));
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
  }
  if (page === "verify") wireVerifyPage();
  if (page === "plan") await wirePlanPage();
  if (page === "content") await wireContentPage();
  if (page === "watch") await wireWatchPage();
  if (page === "account") await wireAccountPage();
});

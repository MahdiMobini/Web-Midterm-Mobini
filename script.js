// If Open-Meteo is down, change these two values to
// "./data/search.json" and "./data/forecast.json"
// and put the sample files next to the project. Change them back before submit.
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";

const CACHE_MS = 30 * 60 * 1000;
const MAX_RECENT = 5;

const form = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const unitBtn = document.getElementById("unit-btn");
const messageEl = document.getElementById("message");
const recentBox = document.getElementById("recent");
const recentList = document.getElementById("recent-list");
const resultsBox = document.getElementById("results");
const resultsList = document.getElementById("results-list");
const currentBox = document.getElementById("current");
const forecastBox = document.getElementById("forecast-box");
const forecastEl = document.getElementById("forecast");
const staleBadge = document.getElementById("stale-badge");

let unit = localStorage.getItem("tempUnit") === "F" ? "F" : "C";
let currentCity = null;
let currentWeather = null;
let dataIsStale = false;

// Table 1 from the assignment: one map for the main card and the 7-day cards.
const WEATHER_CODES = {
  0: ["صاف", "☀️"],
  1: ["کمی ابری", "🌤️"],
  2: ["کمی ابری", "⛅"],
  3: ["ابری", "☁️"],
  45: ["مه", "🌫️"],
  48: ["مه", "🌫️"],
  51: ["نم‌نم باران", "🌦️"],
  53: ["نم‌نم باران", "🌦️"],
  55: ["نم‌نم باران", "🌧️"],
  56: ["نم‌نم باران", "🌧️"],
  57: ["نم‌نم باران", "🌧️"],
  61: ["باران", "🌧️"],
  63: ["باران", "🌧️"],
  65: ["باران", "🌧️"],
  66: ["باران", "🌧️"],
  67: ["باران", "🌧️"],
  71: ["برف", "🌨️"],
  73: ["برف", "❄️"],
  75: ["برف", "❄️"],
  77: ["برف", "🌨️"],
  80: ["رگبار باران", "🌦️"],
  81: ["رگبار باران", "🌧️"],
  82: ["رگبار باران", "⛈️"],
  85: ["رگبار برف", "🌨️"],
  86: ["رگبار برف", "❄️"],
  95: ["رعد و برق", "⛈️"],
  96: ["رعد و برق", "⛈️"],
  99: ["رعد و برق", "⛈️"],
};

// Return Persian text and an emoji for a WMO weather_code.
function weatherInfo(code) {
  return WEATHER_CODES[code] || ["نامشخص", "❔"];
}

// Show numbers with Persian digits.
function toPersianNumber(value, digits) {
  return Number(value).toLocaleString("fa-IR", {
    maximumFractionDigits: digits || 0,
  });
}

// Convert Celsius in the browser so the unit button does not send a new request.
function formatTemp(celsius) {
  const n = unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  return toPersianNumber(n) + (unit === "F" ? "°F" : "°C");
}

// Show a message in the page. Never use alert().
function showMessage(text, type) {
  messageEl.textContent = text;
  messageEl.className = "message" + (type ? " " + type : "");
  messageEl.hidden = false;
}

// Hide the message box.
function hideMessage() {
  messageEl.hidden = true;
  messageEl.textContent = "";
}

// Disable the search button while we wait for the API.
function setLoading(loading) {
  searchBtn.disabled = loading;
  searchBtn.textContent = loading ? "در حال دریافت..." : "جستجو";
}

// Result list must show city, province (admin1) and country.
function resultLabel(city) {
  return [city.name, city.admin1, city.country].filter(Boolean).join("، ");
}

// Main card only shows city name and country.
function cityTitle(city) {
  return [city.name, city.country].filter(Boolean).join("، ");
}

// Cache key is based on coordinates, not on the typed city name.
function cacheKey(city) {
  return "weather-" + Number(city.latitude).toFixed(2) + "," + Number(city.longitude).toFixed(2);
}

// Read JSON from localStorage. Return fallback if it is missing or invalid.
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

// Save JSON in localStorage. Ignore quota / private-mode errors.
function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // storage might be full or blocked; the page can still work
  }
}

// Read the cached forecast for one city.
function getCachedWeather(city) {
  return readJson(cacheKey(city), null);
}

// Save the forecast together with the time we received it.
function saveCachedWeather(city, data) {
  writeJson(cacheKey(city), { savedAt: Date.now(), data: data });
}

// Load the list of recent cities.
function getRecentCities() {
  const list = readJson("recentCities", []);
  return Array.isArray(list) ? list : [];
}

// Put this city at the start of the recent list and keep only 5 items.
function saveRecentCity(city) {
  const key = cacheKey(city);
  const next = getRecentCities().filter(function (item) {
    return cacheKey(item) !== key;
  });
  next.unshift({
    name: city.name,
    admin1: city.admin1 || "",
    country: city.country || "",
    latitude: city.latitude,
    longitude: city.longitude,
  });
  writeJson("recentCities", next.slice(0, MAX_RECENT));
  renderRecent();
}

// Draw the recent-city buttons under the form.
function renderRecent() {
  const list = getRecentCities();
  recentList.innerHTML = "";
  recentBox.hidden = list.length === 0;

  list.forEach(function (city) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = city.name;
    btn.addEventListener("click", function () {
      loadWeatherForCity(city);
    });
    recentList.appendChild(btn);
  });
}

// Draw the city list when search returns more than one place.
function renderResults(cities) {
  resultsList.innerHTML = "";
  cities.forEach(function (city) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = resultLabel(city);
    btn.addEventListener("click", function () {
      loadWeatherForCity(city);
    });
    li.appendChild(btn);
    resultsList.appendChild(li);
  });
  resultsBox.hidden = false;
}

// Fill the big current-weather card. Day/night is only a CSS class.
function renderCurrent() {
  const now = currentWeather.current;
  const info = weatherInfo(now.weather_code);

  document.getElementById("city-name").textContent = cityTitle(currentCity);
  document.getElementById("weather-icon").textContent = info[1];
  document.getElementById("weather-text").textContent = info[0];
  document.getElementById("temp-now").textContent = formatTemp(now.temperature_2m);
  document.getElementById("feels-like").textContent = formatTemp(now.apparent_temperature);
  document.getElementById("humidity").textContent = toPersianNumber(now.relative_humidity_2m) + "٪";
  document.getElementById("wind").textContent =
    toPersianNumber(now.wind_speed_10m, 1) + " km/h";

  staleBadge.hidden = !dataIsStale;
  currentBox.classList.toggle("day", now.is_day === 1);
  currentBox.classList.toggle("night", now.is_day !== 1);
  currentBox.hidden = false;
}

// Fill the seven daily cards. The first card title is "امروز".
function renderForecast() {
  const daily = currentWeather.daily;
  forecastEl.innerHTML = "";

  daily.time.forEach(function (date, i) {
    const info = weatherInfo(daily.weather_code[i]);
    const card = document.createElement("div");
    card.className = "day-card";

    const name = document.createElement("div");
    name.className = "name";
    name.textContent =
      i === 0 ? "امروز" : new Date(date).toLocaleDateString("fa-IR", { weekday: "long" });

    const icon = document.createElement("div");
    icon.className = "icon";
    icon.textContent = info[1];

    const temps = document.createElement("div");
    temps.className = "temps";
    temps.textContent =
      formatTemp(daily.temperature_2m_max[i]) + " / " + formatTemp(daily.temperature_2m_min[i]);

    const rain = document.createElement("div");
    rain.className = "rain";
    rain.textContent = "بارش " + toPersianNumber(daily.precipitation_probability_max[i]) + "٪";

    card.append(name, icon, temps, rain);
    forecastEl.appendChild(card);
  });

  forecastBox.hidden = false;
}

// Redraw current and forecast cards from the data we already have.
function renderAll() {
  if (!currentWeather) return;
  renderCurrent();
  renderForecast();
}

// Update the extra unit button text.
function updateUnitButton() {
  unitBtn.textContent = unit === "C" ? "نمایش به فارنهایت" : "نمایش به سلسیوس";
}

// Fetch JSON. Throw if the HTTP status is not ok.
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("bad response");
  }
  return res.json();
}

// Build the forecast URL in one line with no spaces, as the assignment asks.
function buildWeatherUrl(city) {
  return WEATHER_URL + "?latitude=" + city.latitude + "&longitude=" + city.longitude + "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7";
}

// Load weather for a city that already has coordinates.
async function loadWeatherForCity(city) {
  hideMessage();
  resultsBox.hidden = true;
  cityInput.value = city.name;
  setLoading(true);
  dataIsStale = false;

  const cached = getCachedWeather(city);
  const age = cached ? Date.now() - cached.savedAt : Infinity;

  if (cached && age < CACHE_MS) {
    currentCity = city;
    currentWeather = cached.data;
    renderAll();
    saveRecentCity(city);
    const ageMin = Math.floor(age / 60000);
    const ageText = ageMin < 1 ? "کمتر از یک دقیقه پیش" : toPersianNumber(ageMin) + " دقیقه پیش";
    showMessage("داده از حافظهٔ موقت آمده و " + ageText + " گرفته شده است.");
    setLoading(false);
    return;
  }

  try {
    const data = await fetchJson(buildWeatherUrl(city));
    currentCity = city;
    currentWeather = data;
    dataIsStale = false;
    saveCachedWeather(city, data);
    renderAll();
    saveRecentCity(city);
  } catch (err) {
    if (cached) {
      currentCity = city;
      currentWeather = cached.data;
      dataIsStale = true;
      renderAll();
      saveRecentCity(city);
      showMessage("اتصال برقرار نشد. دادهٔ قدیمی نمایش داده می‌شود.", "warn");
    } else {
      showMessage("دریافت وضعیت هوا ممکن نشد. اتصال اینترنت را بررسی کنید.", "error");
    }
  } finally {
    setLoading(false);
  }
}

// Call the geocoding API. Missing results field means no city was found.
async function searchCity(name) {
  const url = GEO_URL + "?name=" + encodeURIComponent(name) + "&count=5&language=fa";
  const data = await fetchJson(url);
  if (!data.results) {
    return [];
  }
  return data.results;
}

// Handle form submit: Enter or the search button. Do not reload the page.
form.addEventListener("submit", async function (event) {
  event.preventDefault();
  hideMessage();
  resultsBox.hidden = true;

  const name = cityInput.value.trim();
  if (!name) {
    showMessage("لطفاً نام یک شهر را وارد کنید.", "error");
    return;
  }

  currentBox.hidden = true;
  forecastBox.hidden = true;

  setLoading(true);
  try {
    const cities = await searchCity(name);
    if (cities.length === 0) {
      showMessage("شهری با این نام پیدا نشد.", "error");
    } else if (cities.length === 1) {
      await loadWeatherForCity(cities[0]);
    } else {
      renderResults(cities);
    }
  } catch (err) {
    showMessage("جستجوی شهر ممکن نشد. اتصال اینترنت را بررسی کنید.", "error");
  } finally {
    setLoading(false);
  }
});

// Extra: switch C/F, convert locally, and remember the choice.
unitBtn.addEventListener("click", function () {
  unit = unit === "C" ? "F" : "C";
  localStorage.setItem("tempUnit", unit);
  updateUnitButton();
  renderAll();
});

updateUnitButton();
renderRecent();

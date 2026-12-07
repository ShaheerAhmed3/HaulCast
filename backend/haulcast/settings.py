import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
local_env = ROOT / ".env.local"
if local_env.is_file():
    for line in local_env.read_text().splitlines():
        name, separator, value = line.partition("=")
        if separator and name == "TOMTOM_API_KEY" and value.strip():
            os.environ.setdefault(name, value.strip().strip('"').strip("'"))

DEBUG = os.getenv("DJANGO_DEBUG", "0") == "1"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or ("haulcast-local-development" if DEBUG else "")
TOMTOM_API_KEY = os.getenv("TOMTOM_API_KEY", "")
WEATHER_WORKER_URL = os.getenv("WEATHER_WORKER_URL", "").strip()
WEATHER_WORKER_TOKEN = os.getenv("WEATHER_WORKER_TOKEN", "")
ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
if hostname := os.getenv("RENDER_EXTERNAL_HOSTNAME"):
    ALLOWED_HOSTS.append(hostname)

ROOT_URLCONF = "haulcast.urls"
WSGI_APPLICATION = "haulcast.wsgi.application"
INSTALLED_APPS = ["django.contrib.staticfiles"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
STATIC_URL = "/assets/"
STATIC_ROOT = ROOT / "staticfiles"
STATICFILES_DIRS = [ROOT / "frontend/dist/assets"] if (ROOT / "frontend/dist/assets").exists() else []
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
CSRF_COOKIE_SECURE = not DEBUG

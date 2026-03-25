# 🎵 Music School Booking

An open-source, multi-tenant music school class booking platform — responsive, mobile-first, and built for real schools.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-blue.svg)](https://postgresql.org)

---

## ✨ Features

- **Multi-tenant** — one platform, multiple music schools, each fully isolated
- **Role-based access** — Super Admin, School Admin, Teacher, Student
- **Cult Fit-style slot booking** — date strip, stream filters, one-tap booking
- **Teacher availability** — publish individual or weekly repeat slots up to a month ahead
- **Class allocation** — admin assigns N classes per stream to each student; bookings deduct from balance
- **Google OAuth + OTP login** — login with Gmail, email OTP, or phone OTP (Twilio)
- **One-time password** — admin registers user with a temp password; user changes on first login
- **Attendance marking** — teacher/admin can mark present/absent per booking
- **Booking rules** — 1 class per student per stream per day; cancellation window; refund on cancel
- **Responsive & mobile-first** — SPA (single HTML shell + JS router), works on all browsers/devices
- **Email notifications** — booking confirmation, welcome email, OTP (Nodemailer)
- **Docker ready** — one-command deployment with docker-compose

---

## 🏗️ Tech Stack

| Layer        | Technology                         |
|-------------|-------------------------------------|
| Frontend    | HTML5, Vanilla JS (SPA), CSS3       |
| Backend     | Node.js 18+, Express.js             |
| Database    | PostgreSQL 15 (Sequelize ORM)       |
| Auth        | JWT, Google OAuth 2.0, OTP          |
| SMS         | Twilio (pluggable via .env)         |
| Email       | Nodemailer (SMTP)                   |
| Deployment  | Docker / Docker Compose             |

---

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- PostgreSQL 15+
- (Optional) Twilio account for SMS OTP
- (Optional) Google Cloud project for OAuth

### 1. Clone & Install

```bash
git clone https://github.com/YOUR_ORG/music-school-booking.git
cd music-school-booking
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your database, Google OAuth, and Twilio credentials
```

> **For quick local testing:** The app works without Twilio or Google OAuth configured.
> Set `SMS_DEV_MODE=true` — OTPs print to the console instead of sending real SMS.

### 3. Setup Database

```bash
# Start PostgreSQL, then:
node scripts/migrate.js   # creates schema
node scripts/seed.js      # creates demo data (optional)
```

### 4. Start the Server

```bash
npm run dev     # development (with auto-reload)
npm start       # production
```

Open **http://localhost:3000**

---

## 🐳 Docker Deployment

```bash
# Copy and edit your environment variables
cp .env.example .env

# Start everything (app + postgres)
docker-compose up -d

# First time: run seed to create demo users
docker-compose exec app node scripts/seed.js
```

---

## 🔑 Demo Credentials (after seeding)

| Role           | Email                          | Password       |
|----------------|-------------------------------|----------------|
| Super Admin    | superadmin@musicschool.app    | Admin@1234     |
| School Admin   | admin@harmonymusic.in         | Admin@1234     |
| Teacher        | ravi@harmonymusic.in          | Teacher@1234   |
| Student        | arjun@example.com             | Student@1234   |

---

## 📁 Project Structure

```
music-school-booking/
├── server.js                 # Express app entry point
├── src/
│   ├── config/               # Database, Passport (Google OAuth)
│   ├── middleware/           # JWT auth, error handler
│   ├── models/               # Sequelize models (Tenant, User, Stream, Booking…)
│   ├── routes/               # REST API routes
│   └── services/             # OTP, SMS (Twilio), Email (Nodemailer)
├── public/                   # Static frontend (SPA)
│   ├── index.html            # Single HTML shell
│   ├── css/app.css           # App styles
│   └── js/
│       ├── api.js            # API client
│       ├── app.js            # SPA router + state
│       └── views/            # Login, Dashboard, Admin, Teacher, Profile
├── scripts/
│   ├── migrate.js            # DB migration
│   └── seed.js               # Demo data seeder
├── docker-compose.yml
├── Dockerfile
└── .env.example
```

---

## 📡 API Reference

| Method | Endpoint                          | Description                     |
|--------|-----------------------------------|---------------------------------|
| POST   | `/api/auth/login`                 | Login with password             |
| POST   | `/api/auth/otp/request`           | Request OTP (email/phone)       |
| POST   | `/api/auth/otp/verify`            | Verify OTP and get token        |
| GET    | `/api/auth/google`                | Initiate Google OAuth           |
| GET    | `/api/streams`                    | List streams (with teachers)    |
| GET    | `/api/availability`               | List slots (date, stream filter)|
| POST   | `/api/availability`               | Teacher publishes a slot        |
| POST   | `/api/availability/bulk`          | Teacher bulk-publishes slots    |
| POST   | `/api/bookings`                   | Student books a slot            |
| POST   | `/api/bookings/:id/cancel`        | Cancel a booking                |
| POST   | `/api/bookings/:id/attendance`    | Mark attendance                 |
| GET    | `/api/users`                      | List users (admin)              |
| POST   | `/api/users`                      | Register new user (admin)       |
| POST   | `/api/users/:id/allocations`      | Allocate classes to student     |
| GET    | `/api/health`                     | Health check                    |

---

## 🌍 Multi-Tenant Setup

Each music school is a **Tenant**. To onboard a new school:

1. Log in as **Super Admin** (`superadmin@musicschool.app`)
2. POST `/api/tenants` with school name, subdomain, and admin credentials
3. The school admin can then log in and manage their school independently

---

## ⚙️ Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project → **APIs & Services** → **Credentials**
3. Create an **OAuth 2.0 Client ID** (Web application)
4. Add authorized redirect URI: `http://localhost:3000/api/auth/google/callback`
5. Copy Client ID and Secret to your `.env`

---

## 📱 Twilio SMS Setup

1. Create a [Twilio account](https://www.twilio.com/)
2. Get a phone number
3. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` to `.env`
4. Set `SMS_DEV_MODE=false`

---

## 🤝 Contributing

Contributions are welcome! Please open an issue or pull request.

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'Add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

---

## 📄 License

MIT License — free to use, modify, and distribute, including for commercial purposes.
See [LICENSE](LICENSE) for details.

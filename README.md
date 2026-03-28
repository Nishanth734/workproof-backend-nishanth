# WorkProof Backend

Financial Identity API for informal workers in India. Built with Express.js, Supabase, and Groq AI.

## Quick Start

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/workproof-backend.git
cd workproof-backend

# Install dependencies
npm install

# Start the server
npm run dev
```

The server will run at `http://localhost:3000`. Check health at `http://localhost:3000/health`.

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/workers/register` | Register a new worker |
| POST | `/api/workers/login` | Login and get JWT token |
| GET | `/api/workers/:id` | Get worker profile |
| PUT | `/api/workers/:id` | Update worker profile |
| POST | `/api/uploads/upi-pdf` | Upload UPI statement PDF |
| POST | `/api/scores/calculate/:id` | Calculate WorkProof score |
| GET | `/api/scores/:id/latest` | Get latest score |
| GET | `/api/schemes/match/:id` | Get matched government schemes |
| POST | `/api/documents/generate/:id` | Generate financial identity PDF |
| GET | `/api/documents/:id/latest` | Get latest generated document |

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Database:** Supabase (PostgreSQL)
- **Storage:** Supabase Storage
- **AI:** Groq (Llama 3.3 70B)
- **Auth:** JWT

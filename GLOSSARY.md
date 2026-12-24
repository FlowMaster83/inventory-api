# Glossary

Domain terms (product, stock movement, worker) are added when the features that need them are designed.

## Health check

The unauthenticated `GET /health` endpoint. It runs `SELECT 1` against the database. It returns `200 {"status":"ok"}` when the database answers and `503 {"status":"error"}` when it does not. It shows that the server and its database both work.

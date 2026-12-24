# Glossary

Domain terms are added when the features that need them are designed.

## Worker

A person who uses the API. A worker has a unique `username` (case-insensitive), a password and exactly one **role**. There is no public registration. An admin creates workers. The first admin is created from the command line with `npm run worker:create`. A worker is never deleted, because stock movements will refer to them. A worker can be **deactivated** instead.

## Role

The permission level of a worker. There are two roles and they are fixed:

- `admin`: manages workers (`/workers`) and can do everything a storekeeper can.
- `storekeeper`: works with the warehouse endpoints (products, stock movements).

A request with a valid session but without the needed role gets `403 {"error":"forbidden"}`.

## Deactivated worker

A worker who can no longer use the API. Deactivation sets `active` to false and deletes all sessions of that worker. Login is refused for a deactivated worker. Deactivation cannot be undone in the first version.

## Session

A database row that proves a worker logged in. A worker can have many sessions at once (for example a phone and a PC). A session lives 7 days from login and is never renewed. Deleting the row ends the session. Logout deletes only the current session. An expired session is deleted when it is used for the first time after it expired. At each login, the expired sessions of that worker are deleted too.

## Session token

A random 32-byte value that the server sends in the session cookie. The database stores only its SHA-256 hash. The cookie is `HttpOnly`, `SameSite=Strict`, `Path=/`, with `Max-Age` of 7 days. It is `Secure` when `NODE_ENV=production`.

## Public endpoint

An endpoint that needs no session. Only `GET /health` and `POST /auth/login` are public. Every other endpoint, including an unknown path, needs a valid session and returns `401 {"error":"unauthorized"}` without it. To make a new endpoint public, add it to the public allowlist.

## Health check

The unauthenticated `GET /health` endpoint. It runs `SELECT 1` against the database. It returns `200 {"status":"ok"}` when the database answers and `503 {"status":"error"}` when it does not. It shows that the server and its database both work.

## Product

An item kept in the warehouse. A product has a `name`, a unique `sku` (case-insensitive) and a `unit`. `sku` and `unit` cannot change after creation. Only `name` can be changed. A product is never deleted, because stock movements refer to it.

## SKU

The article number of a product (Ukrainian: артикул). 1–40 characters, no spaces. It is unique without regard to case.

## Unit

The unit of measure of a product, for example `pcs`, `kg`, `m`. Free text of 1–16 characters. All quantities of the product are in this unit.

## Stock

The current quantity of one product in the warehouse. It is never negative. It is stored on the product and changes only through a stock movement. A new product has stock 0.

## Stock movement

An immutable record that stock of a product changed. It has a `type` (receipt or write-off), a positive `quantity`, the `worker` who recorded it and a server `createdAt` time. It is never changed or deleted. A mistake is corrected with an opposite movement.

## Receipt

A stock movement that adds stock. It is the only way to put a product into the warehouse, including the first stock of a new product.

## Write-off

A stock movement that removes stock. It is refused with `409 {"error":"insufficient_stock"}` when it is larger than the stock.

## Quantity

A number with at most 3 digits after the decimal point. It must be above 0 and at most 1 000 000 for one movement. It is stored as an integer of thousandths.

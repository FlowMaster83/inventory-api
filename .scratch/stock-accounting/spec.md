# Spec: stock accounting

Status: ready-for-agent

Terms are defined in `GLOSSARY.md`. The data decisions are in `docs/adr/0004-immutable-stock-movements-and-stored-stock.md`.

## Problem Statement

A warehouse worker has no way to keep records in the API. The worker cannot say which products exist, how much of each is in stock, what arrived and what left. Nobody can see who recorded a change. A write-off larger than the stock would give a negative stock, and then the numbers cannot be trusted.

## Solution

The API keeps products (name, SKU, unit) and their stock. Stock goes up through a receipt and down through a write-off. Each of them is a stock movement that is stored for good and shows the worker who recorded it. A write-off larger than the stock is refused, so stock is never negative. A worker can read the current stock of all products and the movement history of one product. Everything needs a logged-in worker. Both roles, `admin` and `storekeeper`, have full access.

## User Stories

1. As a storekeeper, I want to create a product with a name, a SKU and a unit, so that I can record stock for it.
2. As a storekeeper, I want a new product to start with stock 0, so that every unit in the warehouse has a receipt behind it.
3. As a storekeeper, I want a duplicate SKU to be refused, so that two products never share one article number.
4. As a storekeeper, I want SKUs `ab-1` and `AB-1` to count as the same, so that case mistakes do not create duplicates.
5. As a storekeeper, I want an unclear request (empty name, too long text, spaces in the SKU) to be refused with a clear error, so that bad data does not enter the system.
6. As a storekeeper, I want to rename a product, so that I can fix a typo or an old name.
7. As a storekeeper, I want the SKU and the unit to stay fixed, so that old movements keep their meaning.
8. As a storekeeper, I want a rename request that also contains a SKU or a unit to be refused, so that I do not believe a SKU changed when it did not.
9. As a storekeeper, I want to record a receipt of a quantity for a product, so that the stock goes up.
10. As a storekeeper, I want to record a write-off of a quantity for a product, so that the stock goes down.
11. As a storekeeper, I want to write off exactly the whole stock, so that I can empty a shelf and get stock 0.
12. As a storekeeper, I want a write-off larger than the stock to be refused, so that stock is never negative.
13. As a storekeeper, I want a refused write-off to change nothing, so that the stock and the history stay correct.
14. As a storekeeper, I want to record fractional quantities such as 2.5 kg, so that I can work with products measured in kg or m.
15. As a storekeeper, I want the stock to be exact after many fractional movements (for example 0.1 and 0.2 give 0.3), so that rounding errors do not appear.
16. As a storekeeper, I want a quantity of zero, a negative quantity, a text, or more than 3 decimals to be refused, so that a typing mistake does not change the stock.
17. As a storekeeper, I want a quantity above 1 000 000 for one movement to be refused, so that an extra zero is caught.
18. As a storekeeper, I want a request for an unknown product to answer "not found", so that I know the product does not exist.
19. As a storekeeper, I want to see the current stock of all products in one list, so that I know what is in the warehouse.
20. As a storekeeper, I want the list to be sorted by name in a stable order, so that I find a product easily.
21. As a storekeeper, I want to see the movement history of one product, newest first, so that I can follow what happened.
22. As a storekeeper, I want the history in pages, so that a product with many movements stays fast.
23. As a storekeeper, I want to see in each movement the type, the quantity, the time and the worker, so that I know who recorded what and when.
24. As a storekeeper, I want the time of a movement to be set by the server, so that nobody can write a false time.
25. As a storekeeper, I want the author of a movement to be the worker of my session, so that nobody records a movement in the name of another worker.
26. As a storekeeper, I want a movement that I recorded by mistake to be corrected with an opposite movement, so that the history stays honest.
27. As an admin, I want the same warehouse access as a storekeeper, so that I can work in the warehouse when needed.
28. As an admin, I want old movements to show a deactivated worker as their author, so that the history is still complete after a worker leaves.
29. As the owner of the warehouse, I want the stock of each product to always equal the receipts minus the write-offs, so that I can trust the numbers.
30. As the owner of the warehouse, I want every warehouse endpoint to need a login, so that strangers cannot read or change my stock.
31. As the owner of the warehouse, I want a receipt or a write-off to be saved fully or not at all, so that a failure never leaves a movement without a stock change.

## Implementation Decisions

- Two tables: products and stock movements. Fields and rules:

  Product: `id`, `name` (1–120 characters after trimming), `sku` (1–40 characters, no whitespace inside) with a lower-case copy that is unique and is computed in code, `unit` (1–16 characters after trimming), `stock` stored as an integer of thousandths with `CHECK >= 0`, creation time.

  Stock movement: `id`, product, `type` (`receipt` or `writeoff`, with `CHECK`), quantity as an integer of thousandths with `CHECK > 0`, author (worker), creation time set by the server. An index on product and movement id serves the history.
- Quantity in JSON is a number. Strings, `null`, `NaN` and booleans are refused. It must be above 0, at most 1 000 000, with at most 3 digits after the decimal point. The server converts it to thousandths and refuses a value that loses precision. The API returns a quantity as a JSON number.
- A receipt or a write-off is one transaction: the stock update and the movement insert together. A write-off checks the stock inside the transaction. The database `CHECK` is the second barrier.
- Movements are never updated or deleted. Products are never deleted. Only the `name` of a product can be updated.
- The author is the worker of the current session. The client cannot send it.
- Access: all endpoints need a valid session (ADR-0003). They are not added to the public allowlist. Both roles have full access. No session gives `401 {"error":"unauthorized"}`.
- Error bodies use the existing form `{"error": "<code>"}`. Codes: `bad_request` (400), `not_found` (404), `sku_taken` (409), `insufficient_stock` (409).

### API contract

| Endpoint | Body or query | Success | Errors |
| --- | --- | --- | --- |
| `POST /products` | `{name, sku, unit}`, no stock field | `201 {id, name, sku, unit, stock: 0}` | `400`, `409 sku_taken` |
| `PATCH /products/:id` | `{name}`. Any other key gives `400` | `200 {id, name, sku, unit, stock}` | `400`, `404` |
| `GET /products` | none | `200 [{id, name, sku, unit, stock}]`, sorted by name (case-insensitive, in code), then by id, no paging | none |
| `POST /products/:id/receipts` | `{quantity}` | `201` movement | `400`, `404` |
| `POST /products/:id/writeoffs` | `{quantity}` | `201` movement | `400`, `404`, `409 insufficient_stock` |
| `GET /products/:id/movements` | `limit` 1–200 (default 50), `before` movement id | `200 {items, nextBefore}`, newest first | `400`, `404` |

`nextBefore` is the id of the last item when more items exist, otherwise `null`. An invalid `:id` gives `400`.

Movement shape:

```json
{
  "id": 12,
  "productId": 3,
  "type": "receipt",
  "quantity": 2.5,
  "worker": { "id": 1, "username": "anna" },
  "createdAt": "2026-12-24T10:15:00.000Z"
}
```

`worker.username` is the stored username as typed at creation.

## Testing Decisions

- A good test checks the behavior seen from outside: the HTTP status, the body, and the stock and history that later requests return. A test does not check which function ran or how a query is written.
- **Seam 1 (the main seam): HTTP.** Tests call the application through `supertest` on the application factory, with an in-memory database and a logged-in worker, as the existing worker tests do. All rules are checked here: stock, `409 insufficient_stock`, exact fractional sums, authors, history paging, order of the stock list, unknown product, invalid input, both roles, no session.
- **Seam 2 (one narrow exception): the database `CHECK`.** SQLite runs one write at a time, so a real race cannot be made through HTTP. One test inserts directly into the database a change that would make stock negative and expects it to fail. It proves the second barrier. No other test uses the database directly, except to read the state after a refused write-off when HTTP cannot show it.
- A consistency test records a mixed series of receipts and write-offs and checks that the stock equals the sum of the movements read from the history.
- A deactivated author test deactivates a worker through the existing endpoint and reads the old movements.
- Prior art: the existing tests for workers, login and deactivation in the `tests` folder and their shared setup and login helpers.
- Modules tested: the product and movement routes and the stock rules behind them. Tests are written together with the code of each ticket.

## Out of Scope

- Editing or deleting movements, and deleting products.
- Changing the `sku` or the `unit` of a product.
- A note or a reason on a movement.
- Pagination of the product list.
- Filtering the history by date or type.
- Different warehouse rights for different roles.
- Several warehouses or locations, prices, batches and reports.

## Further Notes

- The movement history shows the worker by `id` and `username`. A worker is never deleted, so the author is always known (see Worker in the glossary).
- The unit is free text. The API does not check it against a list and does not convert between units.
- Known limit: a wrong movement is corrected only by an opposite movement. There is no undo.
- Tickets must give, for each ticket, a request to the API that shows the result, and must name the tickets that block it.

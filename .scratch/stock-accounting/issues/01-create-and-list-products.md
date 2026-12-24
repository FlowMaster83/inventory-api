# 01: Create and list products

**What to build:** A logged-in worker creates a product with a name, a SKU and a unit, and reads the list of products with their stock. A new product has stock 0. The product table is added with a migration.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Spec: `.scratch/stock-accounting/spec.md`. Terms: Product, SKU, Unit, Stock in `GLOSSARY.md`. Data decisions: ADR-0004.

- [ ] `POST /products` with `{name, sku, unit}` answers `201 {id, name, sku, unit, stock: 0}`.
- [ ] The body has no stock field. A `stock` key or any other unknown key gives `400 {"error":"bad_request"}`.
- [ ] Invalid fields give `400 {"error":"bad_request"}`: empty name, name over 120 characters, SKU over 40 characters or with whitespace inside, empty unit, unit over 16 characters. Name and unit are trimmed first.
- [ ] A SKU that exists, in any letter case, gives `409 {"error":"sku_taken"}`.
- [ ] `GET /products` answers `200` with `[{id, name, sku, unit, stock}]`, sorted by name (case-insensitive, computed in code), then by id.
- [ ] Both endpoints answer `401 {"error":"unauthorized"}` without a session. They are not in the public allowlist.
- [ ] Both roles, `admin` and `storekeeper`, can use both endpoints.
- [ ] The database refuses a negative `stock` (`CHECK`) and a duplicate lower-case SKU.
- [ ] Check by API: `POST /products`, then `GET /products` shows the product with `stock: 0`.
- [ ] Tests cover every item above through the HTTP seam.
- [ ] `npm test` and `npm run typecheck` pass.

# 0004. Immutable stock movements and stored stock

Status: accepted

## Context

The API tracks products and their stock movements. Stock must never be negative. Every movement must show the worker who recorded it. Two requests can arrive at the same time. Quantities can be fractional (kg, m).

## Decision

- A stock movement is never changed or deleted. A mistake is corrected with an opposite movement.
- A product is never deleted.
- Quantities are stored as integers in thousandths of a unit (`*_milli`). The API accepts and returns a JSON number with at most 3 digits after the decimal point. Strings are rejected. One movement is at most 1 000 000 units, so the number stays exact as a float.
- The current stock is stored in `products.stock_milli` with `CHECK (stock_milli >= 0)`. It is the source for the stock list.
- A receipt or a write-off is one database transaction. It updates `products.stock_milli` and inserts the movement row together. A write-off above the stock is refused before any change with `409 {"error":"insufficient_stock"}`. The `CHECK` is the second barrier.
- A movement stores `workerId` of its author. The time is set by the server.
- The unit of a product and its SKU cannot change after creation. Only its name can be changed.

## Consequences

- The stock list is one read of one table. It needs no sum over the history.
- The history is a reliable audit trail, because rows are never edited.
- `stock_milli` and the movements can drift apart only through a bug or a manual database edit. A test must check that the stock equals the sum of the movements.
- SQLite with `better-sqlite3` runs transactions one at a time (ADR-0001), so two parallel write-offs cannot both pass the check.
- No fix of a wrong movement in place, no change of SKU or unit, and no product archive, in the first version.

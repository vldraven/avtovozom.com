# Customer garage API

The mobile application keeps the existing catalogue, authentication, calculation requests, offers and chats. The new garage stores account-owned cars, maintenance history, documents, delivery stages and customer-care requests.

`backend/app/garage.py` adds six new tables with the existing SQLAlchemy metadata. It does not alter or drop existing tables. `main.py` registers the router and adds an optional priority flag to the existing chat list.

Customers may add cars and claim a purchase. Only an administrator or moderator can confirm a purchase, attach delivery/payment data and update a service request. Confirmed purchases grant priority to open customer-care cases. Revoking confirmation also removes that priority. Unknown payment amounts are nullable and must not be displayed as zero.

Documents and processed avatar/car-photo copies are stored in `/app/private-garage`, outside the public media mount. Both Compose files declare a persistent `garage_private` volume. Downloads require the owner account or the existing administrator/moderator role. Original document bytes are retained. Photo/avatar processing produces a separate JPEG copy. Multipart bodies are bounded before parsing.

A service request uses an owner-scoped idempotency key and creates one context message in the existing platform chat. It includes the account, vehicle, verified purchase date and recent history. Repeating the same request does not create another message. A conflicting payload under the same key returns 409.

## Release checks

Run from the backend directory with the project dependencies installed.

```sh
python -m unittest discover -s tests -p 'test_garage*.py' -v
```

Keep the existing Compose project name and its private garage volume when deploying the backend. The mobile app needs the garage router in the normal API image on every rebuild. A web-only release cannot restore the router.

After deployment verify that GET /garage without a session returns 401, that /openapi.json lists the garage and staff routes, and that /health returns 200. A route-level 404 means the service is missing. A signed-in user without cars should receive a 200 with an empty vehicles list.

# Customer garage API

The mobile application keeps the existing catalogue, authentication, calculation requests, offers and chats. The new garage stores account-owned cars, maintenance history, documents, delivery stages and customer-care requests.

`backend/app/garage.py` adds six new tables with the existing SQLAlchemy metadata. It does not alter or drop existing tables. `main.py` registers the router and adds an optional priority flag to the existing chat list.

Customers may add cars and claim a purchase. Only an administrator or moderator can confirm a purchase, attach delivery/payment data and update a service request. Confirmed purchases grant priority to open customer-care cases. Revoking confirmation also removes that priority. Unknown payment amounts are nullable and must not be displayed as zero.

Documents and processed avatar/car-photo copies are stored in `/app/private-garage`, outside the public media mount. Both Compose files declare a persistent `garage_private` volume. Downloads require the owner account or the existing administrator/moderator role. Original document bytes are retained. Photo/avatar processing produces a separate JPEG copy. Multipart bodies are bounded before parsing.

A service request uses an owner-scoped idempotency key and creates one context message in the existing platform chat. It includes the account, vehicle, verified purchase date and recent history. Repeating the same request does not create another message. A conflicting payload under the same key returns409.

Validation: `python -m unittest discover -s backend/tests -p test_garage.py -v`. Twelve isolated FastAPI/SQLite contracts cover account isolation, staff permissions, private uploads, document preservation, purchase priority, retries, stages and null/zero payments. These are not a substitute for deployment and authenticated checks against PostgreSQL.

## Deployment

Do not run the repository's current blanket `rsync --delete` production workflow for this feature. A release must preserve production source originals, `.env`, media, private garage files, signing/configuration, database and backups. Compare the exact changed production files against the expected base revision before replacing them, preserve a versioned source backup, and restart only the backend after adding its persistent private volume.

The current application can use the existing catalogue/chat/request endpoints immediately. The new garage functions require this server module to be deployed. Keep this distinction explicit in release notes. No production customer records or test messages should be created as part of the isolated contract tests.

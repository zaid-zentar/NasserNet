# Running your store

For the person who runs NasserNet day to day. No programming needed. To put the store
online the first time, see [deploy.md](deploy.md).

The admin is at `https://YOUR-STORE/admin`. It works in Arabic, French and English, on a
computer or a phone.

## Every day

1. **Call queue** → call everyone under "To call now", oldest first.
2. Repeat the items, size, total and address, then save the result:
   - **Confirmed**: the order is ready to prepare.
   - **No answer**: choose when to call again. The order comes back at that time.
   - **Postpone**: pick the date the customer gave you.
   - **Cancel order**: the items go back in stock.
3. **Orders** → move confirmed orders forward as they travel:

| Status | Use it when |
| --- | --- |
| Confirmed | The customer said yes |
| Shipped | You gave the parcel to the delivery company |
| Out for delivery | The courier has it today |
| Delivered | The customer paid. Only these orders count as revenue. |
| Returned | The customer refused the parcel. The items go back in stock. |
| Cancelled | The sale is off before delivery. The items go back in stock. |

**Returned** and **Cancelled** are final: the order cannot be reopened. Place a new one.

4. **Reviews** → approve or reject. Nobody sees a review before you approve it.

The bell shows new orders while the admin is open, within about 15 seconds. Use the
speaker button to turn the sound on or off.

## Products

**Products → New product.** You need a title in three languages, a French description, a
category, prices, stock and at least one picture.

- **Pictures**: JPG, PNG or WebP, up to 25 MB and 10 per product. They are made smaller
  for you and lose hidden data such as the place where they were taken. The first is the
  cover; the star makes another one the cover. **Save** works again once uploads finish.
- **Prices**: the original price and the current price. If the current one is lower, the
  product is shown on sale.
- **Stock**: goes down with each order and comes back after a cancellation or return. At 0
  nobody can order it. Correct it here after a delivery from your supplier.
- **Sizes**: separate them with commas, for example `S, M, L`. Stock is shared by all sizes.
- **Active**: turn it off to hide a product without losing it.
- **Featured**: shows the product first in the home page selection.
- **Quantity offers**: a total price for 2, 3... pieces.
- **Delete**: a product with past orders is hidden for good, so the orders stay readable.

**Categories**: name, picture and position. A category with products cannot be deleted:
move its products first.

Changes can take a few minutes to reach every visitor, because pages are kept in a cache.

## Settings

| Setting | Effect |
| --- | --- |
| Store name, WhatsApp number | Shown across the store. Check the number by tapping it. |
| Seller identity | Your name or company, address, ICE, RC and e-mail, on the legal pages. Fill it in before you sell. |
| Delivery fee, free delivery from | Used for every new order. Old orders keep their price. |
| Announcement bar | The line at the top. Empty hides it in that language. |
| Social links | Full addresses starting with `https://`. Empty hides the icon. |

If you change the free delivery amount, change the announcement text too: it is written by
hand.

## Difficult customers

- **Orders** and **Call queue** show how many parcels a number refused before.
- **Blacklist** flags every order from a number. It does not block the order: you decide
  when you call.

## Numbers

The **Dashboard** shows revenue from delivered orders, the share confirmed, delivered and
refused, low stock, and advice for the last 30 days. Views only count visitors who
accepted measurement cookies, so the real number is higher.

**Orders → Export CSV** saves the list shown, for Excel or Google Sheets. It holds names,
phones and addresses: do not send it around, and delete it when you are done. An
apostrophe before a phone number is normal: it stops Excel from running text as a formula.

## Ads

Add tags to the link in your ad to see which one sells:

```text
https://YOUR-STORE/product/PRODUCT-NAME?utm_source=facebook&utm_campaign=summer
```

Replace `/product/` with `/lp/` for a page with only that product and the order form.
Sources only appear for visitors who accepted measurement cookies.

## Access and safety

- **Add an admin**: Firebase console → Authentication → Add user. Then, on the computer
  that has the project:

  ```powershell
  backend\.venv\Scripts\python.exe scripts\set_admin_claim.py THEIR-EMAIL
  ```

- **Remove an admin**: Firebase console → Authentication → the user → Disable account. It
  works at once.
- Give each person an account of their own and a long, unique password.
- Never send anyone the files `backend\.env` and `frontend\.env`, or the Firebase key. If
  a key may have leaked, create a new one in the Firebase console and delete the old one.
- Turn on two-step sign-in for the Google, Vercel, GitHub and Cloudinary accounts behind
  the store.
- Once a month, check your usage in the Firebase and Cloudinary consoles. The free
  Firebase plan stops answering when its daily limit is reached.

## When something is wrong

| You see | Do this |
| --- | --- |
| The store shows no products | Open `https://YOUR-API/ready`. If it is not `ready`, check the Firebase console: the daily limit or an outage. |
| "Too many requests" | One address placed 5 orders in 10 minutes. Wait 10 minutes. |
| A picture does not upload | Try a JPG. If all fail, check the Cloudinary keys and its usage limit. |
| You cannot sign in | Reset the password in Firebase → Authentication. "Not authorized" means the admin step above was not done. |
| A product change does not show | Wait five minutes and reload. |
| It broke after an update | Vercel → Deployments → the last good one → Promote. |

## Before you open

- [ ] Real WhatsApp number and seller identity saved in Settings
- [ ] Sample products removed and real stock entered
- [ ] Terms, Returns, Privacy and About pages read, in all three languages. They promise
      7 days to return, a refund in 5 working days, delivery in 24 to 72 hours, more than
      120 cities and WhatsApp answers from 9:00 to 21:00. Change what is not true in
      `frontend/src/i18n/locales`, and ask a lawyer to check them against Moroccan law
      (31-08 for online sales, 09-08 for personal data).
- [ ] One real order placed, found in the admin and cancelled

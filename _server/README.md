# Adversyl consultation form

## Deployment options

The standalone page and GitHub Pages support in-browser validation and direct FormSubmit delivery. The browser checks the email format and domain suffix, filters common personal and temporary mail services, accepts only listed services and requires plain project text. The form requires JavaScript. Visitors can still use the separate email link.

**For server enforcement, run the included Node server.** A static host cannot enforce these checks on direct requests. Use Node.js 22 or newer and run these commands from the site directory.

```sh
node --test _server/validation.test.mjs
SITE_ORIGIN=https://adversyl.com HOST=127.0.0.1 PORT=3000 node _server/server.mjs
```

Serve the site through this process behind HTTPS. Forward both the page and the API to it. Serving the static HTML separately would retain direct submission. Set SITE_ORIGIN to the exact public origin with no trailing slash. Set HOST to 0.0.0.0 if your container host requires it. The process serves only the homepage, the embedded assets and POST /api/enquiry.

The server repeats validation, requires the configured browser origin, rejects unknown JSON fields and limits the body to 8 KiB. It forwards only approved fields to the fixed FormSubmit destination. The in-memory limit allows six requests per minute per connecting IP. Behind a proxy, configure per-client throttling at the edge and account for shared proxy addresses. The app ignores forwarded IP headers.

The server needs outbound HTTPS to FormSubmit and a DNS resolver that supports MX records. It requires an explicit non-null mail exchanger and treats lookup failures as temporary errors. Confirm this works with your hosting provider before launch. Neither a mail record nor the domain filters prove employment or control of a mailbox. A confirmation link or code would be required to verify mailbox ownership.

You can set FORMSUBMIT_TOKEN to the random endpoint identifier supplied for the activated inbox. Keep it in the hosting environment. Changing the site does not disable any address-based FormSubmit endpoints already enabled with the provider. Requests sent directly to the provider are outside this server’s control. For exclusive server-side delivery, disable public submissions with the provider and use a private, authenticated mail integration.

## Delivery and data

Delivery goes to info@adversyl.com. Confirm the activation message from FormSubmit and verify a fresh test enquiry reaches the inbox after deployment. The automated tests use simulated DNS and email delivery.

FormSubmit documents 30-day submission retention. The site owner should account for this in the business privacy policy. See [FormSubmit documentation](https://formsubmit.co/documentation) and its [privacy policy](https://formsubmit.co/privacy.pdf).

## Maintenance

The browser embeds copies of domains.mjs and validation.mjs. After editing either module, run `node _server/sync.mjs` and the tests. Update the service list in validation.mjs when adding a service.

The bundled domain data is a snapshot. Review it periodically for changes and false positives. The sources are the [IANA root zone list](https://data.iana.org/TLD/tlds-alpha-by-domain.txt) and [disposable-email-domains](https://github.com/disposable-email-domains/disposable-email-domains), provided under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

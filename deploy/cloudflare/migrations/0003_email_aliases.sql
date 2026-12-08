-- Other addresses of a person who signs in (worker/moments.ts resolveShares): a moment shared with an alias is
-- stored under the sign-in address, and Shared with me also finds older shares made to the alias. Kept by hand:
--   wrangler d1 execute whoi-mpg-visits --remote --command "INSERT INTO email_aliases VALUES ('<alias>', '<sign-in>')"
CREATE TABLE email_aliases (
  alias TEXT PRIMARY KEY,        -- lower case
  email TEXT NOT NULL            -- the Cloudflare Access sign-in, lower case
);
CREATE INDEX email_aliases_email ON email_aliases (email);

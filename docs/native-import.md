# Import drafts into a local Postral profile

Use a trusted local CLI build and Python 3.10 or later. Choose the database for an existing profile, back it up and copy the intended brand ID from the profile snapshot. Keep the database, snapshot and CSV private.

```csv
id,account,body
summer-01,x,"Welcome, everyone"
summer-02,threads,"أهلاً بكم
News from our team"
```

From the repository root after `cargo build --locked --manifest-path native/Cargo.toml --bin postral --target-dir target`, replace the example file names and brand ID.

```sh
python -B tools/import_drafts.py --exe target/debug/postral --db profile.db --brand BRAND_ID news.csv
```

On Windows use `target/debug/postral.exe`. Keep the three headers in order. Use UTF-8, quote fields containing commas or newlines and double embedded quotes. Supply one to 500 rows. Both the CSV and encoded request must fit one MiB. IDs must be unique within the file and use one to 100 ASCII letters, digits, dots, underscores or hyphens. Supported local accounts are `x` and `threads`.

Postral checks account length limits and saves the batch in one transaction. A validation error or ID collision with different original text, account or brand rolls back new rows. Retrying the same IDs and original values preserves edits and existing states. The accepted count includes such retries. An interrupted client may lose the confirmation after commit. Check the profile before retrying. This tool never grants approval, schedules a job or sends a post.

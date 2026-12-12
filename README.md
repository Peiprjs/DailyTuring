# DailyTuring
A script to get the daily Turing Machine puzzle, then store it in this git, then publish it to the adjacent GitHub pages at [daily-turing.peiphy.xyz](daily-turing.peiphy.xyz).

## GitHub Pages calendar
The GitHub Pages root now shows a generated calendar. Da ys with complete data are shown normally and are clickable, while days with missing data are grayed out.

A day is considered complete only when all 5 files are non-empty:
- `criteria`
- `solution`
- `verifiers`
- `hash`
- `score`

# "API" access
The criteria, solution, verifiers, hash, and score can all be obtained by querying the website in the following format:

- **Today's puzzle:** `https://daily-turing.peiphy.xyz/today/<endpoint>`
- **Archived puzzle:** `https://daily-turing.peiphy.xyz/archive/<YYYY-MM-DD>/<endpoint>`

Where `<endpoint>` is one of `criteria`, `solution`, `verifiers`, `hash`, or `score`.

## Downloading with `curl`

Print a single endpoint to stdout (e.g., today's criteria):
```bash
curl -fsSL https://daily-turing.peiphy.xyz/today/criteria
```

Save a single endpoint to a file:
```bash
curl -fsSL -o criteria https://daily-turing.peiphy.xyz/today/criteria
```

Download all 5 files for today:
```bash
for endpoint in criteria solution verifiers hash score; do
  curl -fsSL -o "$endpoint" "https://daily-turing.peiphy.xyz/today/$endpoint"
done
```

Download all 5 files for a specific archived date (replace `2026-04-01` with the desired date):
```bash
DATE="2026-04-01"
mkdir -p "$DATE"
for endpoint in criteria solution verifiers hash score; do
  curl -fsSL -o "$DATE/$endpoint" "https://daily-turing.peiphy.xyz/archive/$DATE/$endpoint"
done
```

## Downloading with `wget`

Download a single endpoint (e.g., today's criteria):
```bash
wget https://daily-turing.peiphy.xyz/today/criteria
```

Print a single endpoint to stdout without saving a file:
```bash
wget -qO- https://daily-turing.peiphy.xyz/today/criteria
```

Download all 5 files for today:
```bash
for endpoint in criteria solution verifiers hash score; do
  wget -q "https://daily-turing.peiphy.xyz/today/$endpoint"
done
```

Download all 5 files for a specific archived date (replace `2026-04-01` with the desired date):
```bash
DATE="2026-04-01"
mkdir -p "$DATE"
for endpoint in criteria solution verifiers hash score; do
  wget -q -P "$DATE" "https://daily-turing.peiphy.xyz/archive/$DATE/$endpoint"
done
```

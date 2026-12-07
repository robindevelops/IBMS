"""Generates thin App Router page.tsx wrappers (server components exporting
metadata) that render client views from src/features. Run from frontend/:
  python3 scripts/gen-pages.py <spec-file>
Spec lines: route | Title | ViewName | module path   (route may contain [param])
Existing page files are left untouched unless --force is given."""
import os, re, sys

APP = "src/app/(app)"
force = "--force" in sys.argv
spec = [a for a in sys.argv[1:] if not a.startswith("--")][0]
for raw in open(spec):
    line = raw.strip()
    if not line or line.startswith("#"):
        continue
    route, title, view, module = [p.strip() for p in line.split("|")]
    path = os.path.join(APP, route.strip("/"), "page.tsx")
    if os.path.exists(path) and not force:
        print("skip", path)
        continue
    os.makedirs(os.path.dirname(path), exist_ok=True)
    params = re.findall(r"\[(\w+)\]", route)
    if params:
        names = ", ".join(params)
        props = " ".join(f'{p}={{{p}}}' for p in params)
        body = f'''import type {{ Metadata }} from "next";
import {{ Suspense }} from "react";
import {{ LoadingState }} from "@/components/shared/states";
import {{ {view} }} from "{module}";

export const metadata: Metadata = {{ title: "{title}" }};

export default function Page({{ params }}: PageProps<"{route}">) {{
  return <Suspense fallback={{<LoadingState />}}>{{params.then(({{ {names} }}) => <{view} {props} />)}}</Suspense>;
}}
'''
    else:
        body = f'''import type {{ Metadata }} from "next";
import {{ {view} }} from "{module}";

export const metadata: Metadata = {{ title: "{title}" }};

export default function Page() {{
  return <{view} />;
}}
'''
    open(path, "w").write(body)
    print("wrote", path)

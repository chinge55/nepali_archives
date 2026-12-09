"""Read both distributions of Aksharantar rows (JSON or Python dict literals)."""
import ast
import json


def parse_row(line):
    stripped = line.lstrip()
    if stripped.startswith("{'"):
        return ast.literal_eval(stripped)
    return json.loads(stripped)

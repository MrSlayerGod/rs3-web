import type { Cs2Vm } from "../cs2vm.ts";
import { ints, push, type Commanded, type CommandSet } from "./commandSet.ts";
import { isTextType } from "../scriptConfig.ts";
import { cutLines } from "./text.ts";

const DAY_MS = 86_400_000, MINUTES_PER_DAY = 1440;
/** RuneScape counts its days from 27 February 2002. */
const RUNE_DAY_ZERO = Date.UTC(2002, 1, 27) / DAY_MS;
export const runeDay = () => Math.floor(Date.now() / DAY_MS - RUNE_DAY_ZERO);
const LANGUAGE = "en-US";

/** Commands that only compute something: text, numbers, places, dates and arrays. */
export function valueCommands({ set, from }: CommandSet, { config }: Commanded) {
  // --- text
  const textOf = (name: string, of: (text: string) => string | number | boolean) => set(name, (vm) => push(vm, of(vm.popString())));
  const character = (code: number) => String.fromCodePoint(Math.max(0, code));
  set("append", (vm) => { const b = vm.popString(); vm.pushString(vm.popString() + b); });
  set("append_num", (vm) => { const n = vm.popInt(); vm.pushString(vm.popString() + n); });
  set("append_char", (vm) => { const code = vm.popInt(); vm.pushString(vm.popString() + character(code)); });
  set("substring", (vm) => { const [start, end] = ints(vm, 2); vm.pushString(vm.popString().slice(start, end)); });
  textOf("lowercase", (text) => text.toLowerCase());
  textOf("uppercase", (text) => text.toUpperCase());
  textOf("removetags", (text) => text.replace(/<[^>]*>/g, ""));
  textOf("escape", (text) => text.replace(/[<>]/g, (ch) => (ch === "<" ? "<lt>" : "<gt>")));
  textOf("urlencode", encodeURIComponent);
  set("compare", (vm) => { const b = vm.popString(), a = vm.popString(); vm.pushInt(a < b ? -1 : a > b ? 1 : 0); });
  set("string_indexof_string", (vm) => { const start = vm.popInt(), part = vm.popString(); vm.pushInt(vm.popString().indexOf(part, start)); });
  set("string_indexof_char", (vm) => { const [code, start] = ints(vm, 2); vm.pushInt(vm.popString().indexOf(character(code), start)); });
  const isCharacter = (name: string, test: RegExp) => from(name, 1, (code) => test.test(character(code)));
  isCharacter("char_isprintable", /[\x20-\x7e\xa0-\xff€]/); isCharacter("char_isalphanumeric", /[a-z0-9]/i); isCharacter("char_isnumeric", /[0-9]/); isCharacter("char_isalpha", /[a-z]/i);
  from("char_touppercase", 1, (code) => character(code).toUpperCase().codePointAt(0)!);
  from("char_tolowercase", 1, (code) => character(code).toLowerCase().codePointAt(0)!);
  set("text_switch", (vm) => { const no = vm.popString(), yes = vm.popString(); vm.pushString(vm.popInt() === 1 ? yes : no); });
  from("tostring_localised", 2, (value) => value.toLocaleString(LANGUAGE));
  from("get_col_tag", 1, (colour) => `<col=${(colour >>> 0).toString(16)}>`);
  const lines = (vm: Cs2Vm) => { const [room, font] = ints(vm, 2); return { font, cut: cutLines(vm.popString(), room, (t) => config.stringWidth(t, font)) }; };
  set("stringwidth", (vm) => { const font = vm.popInt(); vm.pushInt(config.stringWidth(vm.popString(), font)); });
  set("paraheight", (vm) => vm.pushInt(lines(vm).cut.length));
  set("parawidth", (vm) => { const { font, cut } = lines(vm); vm.pushInt(Math.max(0, ...cut.map((line) => config.stringWidth(line, font)))); });
  set("paraline", (vm) => { const line = vm.popInt(); vm.pushString(lines(vm).cut[line] ?? ""); });
  // measurements of a font; the scripts only use the first, the height of a line
  set("unknown_command_37", (vm) => { const { ascent, descent } = config.fontHeight(vm.popInt()); for (const v of [ascent + descent, ascent, descent, 0, 0]) vm.pushInt(v); });

  // --- enums and structs
  set("enum", (vm) => { const [, type, id, key] = ints(vm, 4); push(vm, config.lookupEnum(id, key, isTextType(type))); });
  from("struct_param", 2, (id, key) => config.structParam(id, key));
  from("enum_getoutputcount", 1, config.enumCount);
  from("enum_getreverseindex", 5, (_key, _value, id, value, index) => config.enumReverseIndex(id, value, index));
  from("enum_getreversecount", 3, (_type, id, value) => config.enumReverseCount(id, value));
  set("enum_string", (vm) => { const [id, key] = ints(vm, 2); push(vm, config.lookupEnum(id, key, true)); });
  from("enum_hasoutput", 3, (_type, id, value) => config.enumReverseCount(id, value) > 0);

  // --- numbers
  from("max", 2, Math.max);
  from("min", 2, Math.min);
  from("scale", 3, (value, from, to) => Math.trunc((value * to) / from));
  from("testbit", 2, (value, bit) => (value >>> bit) & 1);
  from("random", 1, (below) => Math.floor(Math.random() * below));
  from("randominc", 1, (most) => Math.floor(Math.random() * (most + 1)));
  from("abs", 1, Math.abs);
  from("not", 1, (value) => ~value);
  from("setbit", 2, (value, bit) => value | (1 << bit));
  from("clearbit", 2, (value, bit) => value & ~(1 << bit));
  from("bitcount", 1, (value) => { let n = value >>> 0, count = 0; for (; n; n &= n - 1) count++; return count; });
  const bitRange = (first: number, last: number) => (last - first === 31 ? -1 : ((1 << (last - first + 1)) - 1) << first);
  from("getbit_range", 3, (value, first, last) => (value & bitRange(first, last)) >>> first);
  from("setbit_range", 3, (value, first, last) => value | bitRange(first, last));
  from("setbit_range_toint", 4, (value, to, first, last) => (value & ~bitRange(first, last)) | ((to << first) & bitRange(first, last)));
  from("interpolate", 5, (y0, y1, x0, x1, x) => Math.trunc(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)));
  from("addpercent", 2, (value, percent) => value + Math.trunc((value * percent) / 100));
  from("invpow", 2, (value, root) => (root === 0 ? 0 : Math.trunc(value ** (1 / root))));
  // 16384 units to a turn, and 16384 for 1 [C]
  const UNIT = 16384;
  from("sin", 1, (angle) => Math.trunc(Math.sin((angle * 2 * Math.PI) / UNIT) * UNIT));
  from("cos", 1, (angle) => Math.trunc(Math.cos((angle * 2 * Math.PI) / UNIT) * UNIT));

  // --- 64-bit numbers, for amounts of money
  set("int_to_long", (vm) => vm.pushLong(BigInt(vm.popInt())));
  const long = (name: string, of: (a: bigint, b: bigint) => bigint) => set(`long_${name}`, (vm) => { const b = vm.popLong(); vm.pushLong(of(vm.popLong(), b)); });
  long("add", (a, b) => a + b); long("sub", (a, b) => a - b); long("multiply", (a, b) => a * b); long("divide", (a, b) => a / b); long("modulo", (a, b) => a % b);
  long("min", (a, b) => (a < b ? a : b)); long("max", (a, b) => (a > b ? a : b));
  set("long_scale", (vm) => { const times = vm.popLong(), by = vm.popLong(); vm.pushLong((vm.popLong() * times) / by); });
  set("long_unpack", (vm) => { const value = vm.popLong(); vm.pushInt(Number(BigInt.asIntN(32, value >> 32n))); vm.pushInt(Number(BigInt.asIntN(32, value))); });
  set("tostring_long", (vm) => { const radix = vm.popInt(); vm.pushString(vm.popLong().toString(radix)); });
  set("tostring_localised_long", (vm) => { vm.popInt(); vm.pushString(vm.popLong().toLocaleString(LANGUAGE)); });

  // --- places in the world: plane, x and y in one number
  from("coordx", 1, (at) => (at >> 14) & 0x3fff);
  from("coordy", 1, (at) => at >>> 28);
  from("coordz", 1, (at) => at & 0x3fff);
  from("movecoord", 4, (at, x, plane, y) => at + y + ((x + (plane << 14)) << 14));

  // --- time
  from("date_minutes", 0, () => Math.floor(Date.now() / 60_000 - RUNE_DAY_ZERO * MINUTES_PER_DAY));
  from("date_runeday", 0, runeDay);
  from("date_minutes_fromruneday", 1, (day) => MINUTES_PER_DAY * (day + RUNE_DAY_ZERO)); // since 1970, unlike date_minutes [C]
  set("date_runeday_todate", (vm) => { const at = new Date((vm.popInt() + RUNE_DAY_ZERO) * DAY_MS); for (const v of [at.getUTCDate(), at.getUTCMonth(), at.getUTCFullYear()]) vm.pushInt(v); });
  from("date_runeday_fromdate", 3, (day, month, year) => Date.UTC(year, month, day) / DAY_MS - RUNE_DAY_ZERO);
  from("date_year", 0, () => new Date().getUTCFullYear());
  from("date_isleapyear", 1, (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0);

  // --- arrays
  const arrays = new Map<number, number[]>(), NUMBER_ARRAYS = 16;
  const numberOf = (operand: object) => ("value" in operand ? Number(operand.value) : 0);
  set("define_array", (vm, { operand }) => arrays.set(numberOf(operand) >>> NUMBER_ARRAYS, new Array(vm.popInt()).fill(0)));
  set("push_array_int", (vm, { operand }) => vm.pushInt(arrays.get(numberOf(operand))?.[vm.popInt()] ?? 0));
  set("push_array_int_leave_index_on_stack", (vm, { operand }) => { const index = vm.popInt(); vm.pushInt(index); vm.pushInt(arrays.get(numberOf(operand))?.[index] ?? 0); });
  set("pop_array_int", (vm, { operand }) => { const [index, value] = ints(vm, 2); (arrays.get(numberOf(operand)) ?? [])[index] = value; });
  set("array_sort", (vm) => {
    const [length, by, along] = ints(vm, 3), keys = arrays.get(by) ?? [], others = arrays.get(along) ?? [];
    const sorted = keys.slice(0, length).map((key, i) => ({ key, other: others[i] })).sort((a, b) => a.key - b.key);
    sorted.forEach(({ key, other }, i) => { keys[i] = key; others[i] = other; });
  });
}

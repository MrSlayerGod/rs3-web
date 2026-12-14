import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeLzma } from "../src/lzma.ts";

const plain = Buffer.concat([Buffer.from("the goblin walks to the castle and the goblin walks back; ".repeat(9)), Buffer.from(Array.from({ length: 256 }, (_, i) => i)), Buffer.alloc(700), Buffer.from("the castle and the goblin")]);

test("LZMA streams of another encoder (liblzma) come out as they went in", () => {
  for (const packed of [
    // lc 3, lp 0, pb 2 and lc 0, lp 2, pb 0
    "XQAAAQAAOhoIznZtuXQdV8a9Xq6SQI8avj3AA3PHzolZWTrqm2HK7EtbOtFCOFWqK4KQFnAA1CrqE1nZiP4kDDByLatg9kls2AWX1HHc574YhjF5usrbG44Gohk6VY8Q8DbgcEv2BYzcCrE63p1FfVbrnX/kTqc+eIC9R0wT/jYyWpguTBSy2Q4z7VYGtkAG2HtTmC/Kt7fasA4QXlGaVkb/ooFYk+8kkCXSZmxp/ABzctyoGiFTyqnFnPbty+n6pB1H4LLF34CsnsrY9Q9FGYjTKSskM6+TUMe4gBJCW/YGhjQ3LFUVFl+8JSINPIoNhJgLfxMWldSY30+h/ZNxP9f743U97tbBCwDwYcRKkPv3Pgk41XDEXmOxaxiqpspudLn///w5T6A=",
    "EgAAAQAAOhrZ1HPCZb4zagLpVviGmaFmycQZWSRqDPVSoLWRFgL17K3+f6KIjB4GE61bFvZfqQTQdO+zmgdQ72R/SNKy1g7I645xMePUz9E3fnV8FSsJHbQ5J16/WgFmsvCb6ayFin8gIEbBadq4UJjYAP/aDbnQnQDgAxiTakY1EZKdtaAIJsYfrBAIErrVPFT2e9XL11QUqeZx7ecaR4fN97u9lPXk6SxkmxPqvqDtJ1Pqnv3mvKRWdLrnnODfahpeSiFappsUkw2i3/X7PT+559cSU8v8npvSCVGla+a7U2nEJ2X3z0F/cHRAVBY68vAQ6uPpWnkO3bpZ1gncK4vps409gwlALocWlRgu6BqlPMzaHlWCoP7oCIhjXSDqlTn4qACQbUojYmOolhkbF/FudiwNwwTodTELJMLuYVINN///9g77gA==",
  ]) assert.ok(decodeLzma(Buffer.from(packed, "base64"), plain.length).equals(plain));
});

test("damaged data does not pass for good", () => {
  assert.throws(() => decodeLzma(Buffer.from("XQAAAQD//////////////w==", "base64"), 100));
});

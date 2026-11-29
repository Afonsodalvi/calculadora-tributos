// Reference vectors of Go 1.27 compress/zlib at BestCompression for test/danfse/flate.test.js:
//   go run . > ../../../../fixtures/danfse/zlib-go.json
package main

import (
	"bytes"
	"compress/zlib"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"strings"
)

func z(data []byte) []byte {
	var b bytes.Buffer
	w, _ := zlib.NewWriterLevel(&b, zlib.BestCompression)
	w.Write(data)
	w.Close()
	return b.Bytes()
}

func lcg(n int, seed uint32, mod uint32) []byte {
	out := make([]byte, n)
	x := seed
	for i := range out {
		x = x*1664525 + 1013904223
		out[i] = byte((x >> 24) % mod)
	}
	return out
}

func main() {
	type caso struct {
		Nome   string `json:"nome"`
		Hex    string `json:"hex,omitempty"`
		Sha256 string `json:"sha256"`
		Tam    int    `json:"tamanho"`
	}
	entradas := []struct {
		nome string
		d    []byte
	}{
		{"vazio", []byte{}},
		{"um-byte", []byte("a")},
		{"curto", []byte("hello hello hello hello")},
		{"texto-pdf", []byte(strings.Repeat("q\n0.5 w\n0 0 0 RG\n8.503937 799.937244 m\n586.771654 799.937244 l\nS\nQ\n", 40))},
		{"aleatorio-1k", lcg(1000, 7, 256)},
		{"aleatorio-100k", lcg(100000, 11, 256)},
		{"baixa-entropia-200k", lcg(200000, 13, 4)},
		{"repetitivo-300k", []byte(strings.Repeat("abcabcabd", 33334))},
		{"literais-longos", lcg(70000, 17, 64)},
	}
	var out []caso
	for _, e := range entradas {
		c := z(e.d)
		s := sha256.Sum256(c)
		k := caso{Nome: e.nome, Sha256: hex.EncodeToString(s[:]), Tam: len(c)}
		if len(c) <= 200 {
			k.Hex = hex.EncodeToString(c)
		}
		out = append(out, k)
	}
	json.NewEncoder(os.Stdout).Encode(out)
}

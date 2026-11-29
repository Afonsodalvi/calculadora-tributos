// Dumps the Go 1.27 unicode tables and folio v0.10.1 metrics used by src/danfse (input of
// test/danfse/ferramentas/gerar-dados.mjs):  go run . > godump.json  (go.sum: copy from the upstream).
package main

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"unicode"

	"github.com/carlos7ags/folio/font"
)

type rng [3]int

func ranges(t *unicode.RangeTable) []rng {
	var out []rng
	for _, r := range t.R16 {
		out = append(out, rng{int(r.Lo), int(r.Hi), int(r.Stride)})
	}
	for _, r := range t.R32 {
		out = append(out, rng{int(r.Lo), int(r.Hi), int(r.Stride)})
	}
	return out
}

func main() {
	res := map[string]any{}
	res["unicodeVersion"] = unicode.Version
	res["Mn"] = ranges(unicode.Mn)
	res["Mc"] = ranges(unicode.Mc)
	res["Me"] = ranges(unicode.Me)
	res["Cc"] = ranges(unicode.Cc)
	res["Cf"] = ranges(unicode.Cf)
	// strings.TrimSpace whitespace set
	var ws []int
	for r := rune(0); r <= 0x10FFFF; r++ {
		if unicode.IsSpace(r) {
			ws = append(ws, int(r))
		}
	}
	res["space"] = ws
	// ToUpper / ToLower differences
	up := map[string]int{}
	lo := map[string]int{}
	for r := rune(0); r <= 0x10FFFF; r++ {
		if r >= 0xD800 && r <= 0xDFFF {
			continue
		}
		if u := unicode.ToUpper(r); u != r {
			up[fmt.Sprint(int(r))] = int(u)
		}
		if l := unicode.ToLower(r); l != r {
			lo[fmt.Sprint(int(r))] = int(l)
		}
	}
	res["upper"] = up
	res["lower"] = lo
	// fonts: widths (non-default) and kerning
	set := []rune{}
	for r := rune(0); r <= 0x2FF; r++ {
		set = append(set, r)
	}
	for r := rune(0x2000); r <= 0x22FF; r++ {
		set = append(set, r)
	}
	for r := rune(0xFB00); r <= 0xFB0F; r++ {
		set = append(set, r)
	}
	fonts := map[string]any{}
	for _, f := range []*font.Standard{font.Helvetica, font.HelveticaBold} {
		def := f.MeasureString("\x00", 1000)
		w := map[string]float64{}
		for r := rune(1); r <= 0x2FFFF; r++ {
			if r >= 0xD800 && r <= 0xDFFF {
				continue
			}
			s := string(r)
			if v := f.MeasureString(s, 1000); v != def {
				w[fmt.Sprint(int(r))] = v
			}
		}
		k := map[string]float64{}
		for _, a := range set {
			for _, b := range set {
				if v := f.Kern(a, b); v != 0 {
					k[fmt.Sprint(int(a))+","+fmt.Sprint(int(b))] = v
				}
			}
		}
		fonts[f.Name()] = map[string]any{"default": def, "widths": w, "kern": k, "ascent": f.Ascent(1000)}
	}
	res["fonts"] = fonts
	rad := 45 * math.Pi / 180.0
	res["cos45"] = math.Cos(rad)
	res["sin45"] = math.Sin(rad)
	b, _ := json.Marshal(res)
	os.Stdout.Write(b)
}

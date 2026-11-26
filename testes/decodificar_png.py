#!/usr/bin/env python3
# Lê códigos de barras de uma imagem (PNG da impressão) com decodificadores INDEPENDENTES do código do INOVA:
#  • Code 128: decodificador próprio escrito aqui, usando a tabela de padrões do reportlab (biblioteca de terceiros), não a do INOVA.
#  • EAN-13 / EAN-8 / UPC-A: o detector de código de barras do OpenCV.
# Uso: decodificar_png.py arquivo.png   → imprime um JSON {"code128": [...], "ean": [...]}
import sys, json
import cv2, numpy as np
from reportlab.graphics.barcode import code128 as _c

LETRA = {'a': 1, 'b': 2, 'c': 3, 'd': 4}
def padrao(s):
    # notação do reportlab: pares (largura da barra em maiúscula, largura do espaço em minúscula); o stop termina com uma barra solta
    return tuple(LETRA[c.lower()] for c in s)
TABELA = {padrao(v): k for k, v in _c._patterns.items() if k != 106}
STOP = padrao(_c._patterns[106])

def decodificar_linha(runs):
    # runs: lista de (é_preto, comprimento) de uma linha da imagem
    for i in range(len(runs)):
        if not runs[i][0] or i + 6 > len(runs): continue
        m = sum(r[1] for r in runs[i:i + 6]) / 11.0
        if m < 1.2: continue
        j = i; valores = []; ok = True
        while True:
            if j + 7 <= len(runs):   # tenta o stop (7 elementos, 13 módulos)
                st = tuple(max(1, min(4, round(r[1] / m))) for r in runs[j:j + 7])
                if st == STOP and len(valores) >= 3: break
            if j + 6 > len(runs): ok = False; break
            m = max(1.0, sum(r[1] for r in runs[j:j + 6]) / 11.0)
            ws = tuple(max(1, min(4, round(r[1] / m))) for r in runs[j:j + 6])
            if ws not in TABELA: ok = False; break
            valores.append(TABELA[ws]); j += 6
            if len(valores) > 100: ok = False; break
        if not ok or len(valores) < 3: continue
        start, dados, chk = valores[0], valores[1:-1], valores[-1]
        if start not in (103, 104, 105): continue
        soma = start + sum(v * (k + 1) for k, v in enumerate(dados))
        if soma % 103 != chk: continue
        modo = 'C' if start == 105 else 'B' if start == 104 else 'A'; txt = ''
        for v in dados:
            if modo == 'C':
                if v == 100: modo = 'B'
                elif v == 101: modo = 'A'
                elif v < 100: txt += '%02d' % v     # em C, 99 é o par de dígitos "99", não troca de modo
            elif v == 99: modo = 'C'
            elif v == 100: modo = 'B'
            elif v == 101: modo = 'A'
            elif v < 96: txt += chr(v + 32)
        return txt
    return None

def code128(gray):
    achados = []
    h, w = gray.shape
    for y in range(0, h, max(1, h // 80)):
        linha = gray[y] < 128
        runs = []; atual = linha[0]; n = 0
        for px in linha:
            if px == atual: n += 1
            else: runs.append((bool(atual), n)); atual = px; n = 1
        runs.append((bool(atual), n))
        t = decodificar_linha(runs)
        if t and t not in achados: achados.append(t)
    return achados

def ean(gray):
    # O detector do OpenCV é sensível à resolução: tenta algumas escalas/suavizações até ler (o mesmo PNG, sem mexer no conteúdo).
    det = cv2.barcode.BarcodeDetector(); achados = []
    for esc, blur in ((1, 0.8), (1, 1.0), (0.5, 0.6), (1, 1.5), (0.5, 1.0), (2, 0.8), (3, 0.8), (0.75, 1.0)):
        im = cv2.resize(gray, None, fx=esc, fy=esc, interpolation=cv2.INTER_AREA if esc < 1 else cv2.INTER_CUBIC)
        im = cv2.GaussianBlur(im, (0, 0), blur)
        im = cv2.copyMakeBorder(im, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=255)
        r = det.detectAndDecodeWithType(im)
        if r[0] and r[1]:
            for c, t in zip(r[1], r[2]):
                if c and (c, t) not in achados: achados.append((c, t))
        if achados: break
    return achados

if __name__ == '__main__':
    im = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)
    print(json.dumps({'code128': code128(im), 'ean': ean(im)}))

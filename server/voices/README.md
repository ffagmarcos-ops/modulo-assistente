# Vozes locais (Piper) — narração offline

Baixe a voz pt-BR (grátis, ~63 MB) para esta pasta:

- https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx
- https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx.json

E instale o Piper: `pip install piper-tts` (no Windows: `py -m pip install piper-tts`).

A voz faber é masculina; para avatar feminino sem voz própria, o Guia
deriva a voz com ajuste de tom. Alternativas melhores sem baixar nada:
`pip install edge-tts` (vozes neurais pt-BR feminina/masculina, precisa de
internet) ou, no Windows, a voz do próprio sistema (SAPI) já funciona.

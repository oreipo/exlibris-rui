# Encomendas automáticas (servidor gratuito no Google)

Um pequeno programa que corre na conta Google do Rui, de graça. De 30 em 30 minutos lê os emails das livrarias (Wook, Bertrand, Fnac, Almedina, Amazon…) e da CTT, percebe que livros são, a loja, o nº da encomenda e o nº de envio, e segue o estado (encomendado › a caminho › entregue). A app vai buscar essa lista sozinha.

Só lê emails desses remetentes (ou com a etiqueta **Livros**). Não guarda senhas nem chaves no código.

## Instalar (uma vez, uns 10 minutos, no computador)

1. Entra no **Gmail que recebe os emails das encomendas** (o do Rui).
   Se o Rui não usar Gmail: cria um Gmail para a app e, no email dele, põe uma regra para reencaminhar os emails das livrarias para esse Gmail.
2. Abre **script.google.com** › **Novo projeto**. Dá-lhe o nome *Ex libris encomendas*.
3. Apaga o que lá estiver e cola todo o conteúdo de
   https://raw.githubusercontent.com/oreipo/exlibris-rui/main/server/encomendas.gs
   Carrega no ícone de guardar.
4. *(Recomendado)* Roda dentada à esquerda (**Definições do projeto**) › **Propriedades do script** › **Adicionar propriedade**:
   nome `ANTHROPIC_KEY`, valor = a chave da Anthropic. Com ela, percebe os títulos dos livros em qualquer email. Sem ela, só apanha loja, números e estado.
5. Volta ao **Editor**, escolhe a função **configurar** na barra de cima e carrega em **Executar**.
   O Google pede autorização: escolhe a conta › **Avançadas** › **Aceder a Ex libris encomendas (não seguro)** › **Permitir**. (O aviso aparece em todos os programas próprios que não passaram pela loja do Google.)
6. **Implementar** › **Nova implementação** › engrenagem › **Aplicação Web**.
   *Executar como:* **Eu**. *Quem tem acesso:* **Qualquer pessoa**. › **Implementar**.
   (O endereço só responde a quem tiver o código secreto que vai no link do passo seguinte.)
7. Escolhe a função **enviarLigacao** e carrega em **Executar**. Chega um email a esta conta com o link **Ligar as encomendas automáticas**.
8. No **iPhone do Rui**, abre esse email e toca no link. A app abre e fica ligada. Pronto.

## Depois

- Na app, em **Listas › Encomendas**, aparece «Automático ligado» e o botão **Verificar agora**.
- Quando um livro é entregue, a app avisa; o Rui toca em **Chegou** e escolhe a prateleira.
- Para outra loja: acrescenta o domínio à lista `SENDERS` no início do código, ou põe a etiqueta **Livros** nesses emails.
- Se mudares o código, faz **Implementar › Gerir implementações › editar › Nova versão** (o endereço mantém-se).

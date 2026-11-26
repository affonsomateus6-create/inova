import { criarDados } from "./dadosService";
import { supabase } from "./supabase";
import { cacheLocal, ligarSincronizacao } from "./storage-shim";

// Instância única do motor de dados, já ligada ao Supabase e ao window.storage do app.
export const dados = supabase ? criarDados({ supabase, cache: cacheLocal }) : null;
if (dados) ligarSincronizacao(dados);

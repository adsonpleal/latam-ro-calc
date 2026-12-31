import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Dataset } from './data/dataset';
import { registerDiscoveryTools } from './tools/discovery';
import { registerBridgeTools, registerCalculationTools } from './tools/calculate';
import { registerCustomItemTools } from './tools/custom-items';
import { Shortener } from './engine/share';

/**
 * Keeps AJV out of the request path.
 *
 * The SDK constructs `new AjvJsonSchemaValidator()` per `McpServer` — which here means per
 * request — and that constructor builds an Ajv instance and registers its formats, even
 * though the only thing that ever calls the validator is elicitation's `requestedSchema`.
 * We register no `outputSchema` and never elicit, so passing one explicitly skips that work
 * on every POST.
 *
 * It does NOT shrink the bundle: the SDK's import of the provider is static and referenced,
 * so esbuild keeps Ajv either way. Workers would refuse to run its codegen (`new Function`
 * is blocked), which is another reason never to reach it.
 *
 * It throws rather than returning `valid` so that adding an `outputSchema` later fails
 * loudly here instead of silently skipping validation.
 */
const unreachableValidator = {
  getValidator() {
    throw new Error(
      'Validação de JSON Schema não está disponível: nenhuma ferramenta declara outputSchema ' +
        'e elicitation não é usada. Se isso mudou, registre um validador compatível com Workers ' +
        '(@modelcontextprotocol/sdk/validation/cfworker).',
    );
  },
};

/**
 * A fresh McpServer per request. Registration is microseconds — the expensive state
 * (the dataset and its indexes) is shared read-only and never rebuilt.
 */
export function createMcpServer(dataset: Dataset, shortener?: Shortener): McpServer {
  const server = new McpServer(
    { name: 'ro-calc-latam', version: '1.0.0' },
    {
      jsonSchemaValidator: unreachableValidator as any,
      instructions:
        'Simulador de dano de Ragnarok Online LATAM. Fluxo típico: list_classes → list_skills → search_items → calculate. ' +
        'Toda ferramenta que recebe uma build aceita um link do simulador em `build.share`, com overrides esparsos por cima — ' +
        'então, se a pessoa colar um link, use-o direto em vez de remontar a build. ' +
        'Antes de montar uma peça, item_options diz os encaixes, encantes e limites dela; validate_build confere a build pronta e conta os pontos que sobram. ' +
        'Modo ROS (torneio RO Stars, PvP): use `ros: true` na build e em search_items, item_options e list_skills. É nível 170/60, só itens da loja do torneio até 20.000.000 z, ' +
        'e 177 pontos na árvore de habilidades (`skillTree`; ids em list_skills com `kind: "tree"`). O alvo é outro jogador: `target.player` recebe o link da build dele. ' +
        'Devolva sempre o `share` do resultado para que ela possa abrir e conferir no simulador.',
    },
  );

  registerDiscoveryTools(server, dataset);
  registerCalculationTools(server, dataset, shortener);
  registerBridgeTools(server, dataset, shortener);
  registerCustomItemTools(server, dataset, shortener);

  return server;
}

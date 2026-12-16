import type { CaseId, PracticeLocale } from "./scenarios.ts";

type Decision = { title: string; protect: string; sacrifice: string; depends: string; risk: string; verify: string; reading: string };
type CaseCopy = { category: string; title: string; situation: string; focus: string; decisions: [Decision, Decision, Decision] };

export const practiceCopy = {
  es: {
    debt: {
      category: "Liquidez y deuda", title: "Invertir mientras pagas deuda cara",
      situation: "Una inversión que te ofrece un conocido compite con el costo de tu deuda. Tu ahorro total incluye el fondo de emergencia y el flujo libre informado ya descuenta las cuotas actuales.",
      focus: "¿Qué margen dejas para un imprevisto?",
      decisions: [
        { title: "Pagar toda la deuda", protect: "Elimina el saldo y su costo contractual futuro.", sacrifice: "Gran parte de la liquidez disponible.", depends: "La liquidación cubre todas las obligaciones y el saldo informado coincide con el importe de prepago.", risk: "La reserva resultante cubre poco margen frente a una emergencia grande.", verify: "Valor exacto de liquidación, comisiones y estabilidad de ingresos.", reading: "La liberación de la cuota presupone una liquidación completa, sin costes de prepago y sin otros cambios en el presupuesto." },
        { title: "Invertir todo y seguir pagando", protect: "Participación completa en la oportunidad.", sacrifice: "Disponibilidad del ahorro, incluido el fondo de emergencia.", depends: "Rendimiento efectivo, condiciones de rescate y continuidad del flujo mensual.", risk: "La deuda sigue vigente. El rendimiento puede ser inferior al ofrecido y el producto puede perder valor.", verify: "Periodo de rescate, impuestos y comisiones, riesgo de pérdida y flujo después de la cuota.", reading: "Comparar tasas anuales muestra la diferencia de referencia. El costo contractual y el rendimiento incierto tienen naturalezas distintas." },
        { title: "Reservar y amortizar lo más caro", protect: "Una parte del ahorro queda reservada para imprevistos.", sacrifice: "Inversión inmediata y, en muchos supuestos, liquidación total.", depends: "Importe amortizado, imputación al capital y tratamiento contractual del prepago.", risk: "Un saldo menor puede reducir intereses futuros; la cuota puede mantenerse y el plazo puede cambiar. Se requiere el calendario y las condiciones del crédito.", verify: "Si el abono reduce cuota o plazo y cuánto cuestan las comisiones de prepago.", reading: "Reserva y capacidad de amortización cambian juntas. La cuota posterior se muestra solo cuando puede deducirse." },
      ],
    },
    offer: {
      category: "Producto dudoso", title: "Rentabilidad alta, referidos y cupos limitados",
      situation: "Una comunidad privada presenta una oferta de inversión con pagos mensuales y bonos por invitar personas. La empresa dice recibir y custodiar el capital. La fuente de los rendimientos y las condiciones completas de retiro siguen sin acreditarse.",
      focus: "¿Quién recibe tu dinero y quién responde por él?",
      decisions: [
        { title: "Pedir documentos y verificar fuera del grupo", protect: "Tiempo para contrastar la oferta antes de entregar el capital.", sacrifice: "Acceso inmediato al supuesto cupo.", depends: "Obtener documentación y poder contrastarla fuera del material comercial.", risk: "Un contrato breve o testimonios pueden dar confianza sin aclarar la custodia ni la solvencia.", verify: "Entidad legal, registro del supervisor aplicable, custodio, estados auditados y derechos contractuales.", reading: "La cifra ofrecida y la rentabilidad demostrada son datos distintos. Verificar quién sostiene cada promesa permite evaluar el riesgo de contraparte." },
        { title: "Entrar con el mínimo por recomendación", protect: "Acceso a las condiciones anunciadas.", sacrifice: "Disponibilidad y control sobre el capital transferido.", depends: "Capacidad de pago de la contraparte y ejecución de lo acordado.", risk: "Los pagos iniciales no demuestran sostenibilidad. El promotor tiene un incentivo económico por la entrada.", verify: "Beneficiario de la transferencia, fórmula de comisiones, retiro y contraparte obligada.", reading: "El incentivo ilustrado se calcula sobre el aporte mínimo. Falta confirmar su base contractual y quién lo paga." },
        { title: "No transferir sin verificación independiente", protect: "Disponibilidad del capital y libertad de decidir más adelante.", sacrifice: "Acceso a la oportunidad mientras sigan vigentes las condiciones anunciadas.", depends: "Mantener el criterio de verificación aunque haya presión comercial.", risk: "La oferta puede cerrar antes de que puedas evaluarla.", verify: "Fuente económica del retorno, custodia segregada, jurisdicción y reclamación si se suspenden retiros.", reading: "Este caso ficticio permite reconocer información insuficiente. Las alertas sirven para hacer preguntas y no constituyen un dictamen sobre legalidad." },
      ],
    },
    property: {
      category: "Finca raíz", title: "¿El arriendo alcanza para sostener la compra?",
      situation: "Un vendedor afirma que el apartamento prácticamente se paga con el arriendo. La cuota inicial consume la mayor parte del efectivo disponible y vender puede llevar varios meses.",
      focus: "¿Cuánto tendrías que aportar cada mes?",
      decisions: [
        { title: "Comprar ahora", protect: "Acceso inmediato al inmueble.", sacrifice: "Liquidez y diversificación.", depends: "Ocupación, costos, cuota y capacidad de aportar de tu bolsillo.", risk: "Vacancia o gastos mayores pueden aumentar el déficit y acelerar el uso de la reserva.", verify: "Renta comparable, costos de adquisición y venta, contrato del crédito y gastos reales.", reading: "El flujo después de la cuota mide el efectivo que entra o sale. Parte de la cuota puede amortizar capital." },
        { title: "Comprar con mayor reserva", protect: "Capacidad de cubrir vacancia, reparaciones e imprevistos.", sacrifice: "Tiempo o condiciones de financiación.", depends: "Lograr una reserva adicional sin deteriorar la capacidad de cubrir el flujo.", risk: "Una reserva absorbe déficits durante un tiempo. El saldo mensual depende del arriendo y de los gastos.", verify: "Importe adicional de reserva, precio final, crédito y gastos de cierre.", reading: "Las cifras comparables describen la misma compra. El efecto de una reserva mayor queda indeterminado hasta fijar el importe y cómo se financia." },
        { title: "Posponer y comparar", protect: "Efectivo, flexibilidad y tiempo para comparar.", sacrifice: "Compra inmediata y condiciones actuales.", depends: "Usar el plazo para contrastar precio, renta, crédito y alternativas.", risk: "La propiedad podría venderse o cambiar de precio.", verify: "Plazo realista de venta, costo de oportunidad y sensibilidad a vacancia.", reading: "Sin compra se conservan las disponibilidades iniciales. El flujo de la propiedad se muestra como referencia para evaluar la oportunidad." },
      ],
    },
    etf: {
      category: "Bolsa / ETF", title: "Entrar después de una gran subida",
      situation: "Un ETF de renta variable acaba de subir en este caso hipotético. Te preocupa quedar fuera y, al mismo tiempo, una pérdida podría cambiar tu decisión. El fondo de emergencia está separado.",
      focus: "¿Qué pérdida implica el tamaño de la posición?",
      decisions: [
        { title: "Entrar gradualmente", protect: "Mantiene una parte en efectivo y distribuye los momentos de entrada.", sacrifice: "Participación completa en una subida inmediata.", depends: "Cumplir un calendario y definir el destino del efectivo pendiente.", risk: "Si el precio sube, los importes que aún no se invirtieron participan menos. Una etapa posterior puede tener otra exposición.", verify: "Calendario, aportes, comisiones y tratamiento del efectivo.", reading: "El cálculo toma la exposición de la primera etapa en el momento de la caída. El efectivo mantiene su valor nominal." },
        { title: "Invertir todo ahora", protect: "Participación completa en el movimiento del ETF desde el inicio.", sacrifice: "Margen para distribuir el punto de entrada.", depends: "Que la posición sea sostenible frente a pérdidas y necesidades de liquidez.", risk: "Toda la caída hipotética del ETF afecta al capital disponible.", verify: "Horizonte real, aportes, tolerancia monetaria y necesidad de efectivo.", reading: "El ETF podría seguir cayendo o no recuperar su precio. La rentabilidad de recuperación es una relación matemática." },
        { title: "Esperar una corrección", protect: "Capital disponible antes de entrar.", sacrifice: "Participación en el mercado mientras esperas.", depends: "Una regla de entrada, un plazo y un plan si la caída no ocurre.", risk: "El precio puede subir durante la espera o la corrección puede no llegar.", verify: "Criterio de entrada, uso del efectivo y coste de oportunidad.", reading: "El efectivo se supone estable en términos nominales durante este choque. Eso deja fuera inflación, intereses y cambios posteriores." },
      ],
    },
    portfolio: {
      category: "Portafolio familiar", title: "Muchos activos, una meta cercana",
      situation: "La familia tiene una necesidad prevista dentro de dos años. Unos quieren reservar el dinero de la meta. Otros prefieren mantener o ampliar la exposición a activos de crecimiento.",
      focus: "¿Cuánto de la meta está cubierto con efectivo?",
      decisions: [
        { title: "Separar la meta y rebalancear", protect: "Disponibilidad de la parte destinada a la meta cercana.", sacrifice: "Participación en las subidas sobre el importe reservado.", depends: "Que el importe de la meta sea suficiente y el efectivo esté disponible a tiempo.", risk: "Las posiciones restantes siguen sujetas a pérdidas. La simulación deja fuera costes de venta e impuestos.", verify: "Importe y vencimiento de la meta, disponibilidad real y coste de rebalancear.", reading: "La asignación ilustrativa eleva el efectivo hasta la meta y reduce proporcionalmente los seis activos restantes." },
        { title: "Mantener la composición actual", protect: "Continuidad de la cartera y evita las ventas del rebalanceo.", sacrifice: "Cobertura completa de la meta con efectivo.", depends: "Liquidez al vencimiento o flexibilidad para retrasar el gasto.", risk: "Una caída cerca de la fecha de uso puede obligar a vender posiciones con pérdida.", verify: "Flexibilidad de la meta, liquidez y acuerdo familiar sobre pérdidas.", reading: "Oro, bonos y los demás activos pueden tener funciones distintas. Su valor fluctúa y una venta a tiempo no equivale a efectivo disponible hoy." },
        { title: "Aumentar bolsa y cripto", protect: "Participación en posibles subidas de esas clases de activo.", sacrifice: "Efectivo y parte del peso de oro y bonos.", depends: "Que se pueda cumplir la meta aun con menos efectivo y con más exposición a caídas.", risk: "El faltante puede aumentar justo cuando sea necesario vender.", verify: "Pesos finales, liquidez, costes, impuestos y acuerdo sobre la pérdida asumida.", reading: "La asignación ilustrativa reduce cinco puntos de efectivo, oro y bonos, y añade ocho al S&P 500 y siete a criptoactivos." },
      ],
    },
  },
  en: {
    debt: {
      category: "Liquidity and debt", title: "Investing while carrying expensive debt",
      situation: "An investment introduced by someone you know competes with the cost of your debt. Total savings include the emergency fund, and reported free cash flow is already net of current payments.",
      focus: "How much room would you leave for a surprise?",
      decisions: [
        { title: "Pay off all debt", protect: "Eliminates the balance and its future contractual cost.", sacrifice: "Much of your available liquidity.", depends: "The payoff covers every obligation and the reported balance matches the settlement amount.", risk: "The resulting reserve leaves limited room for a large emergency.", verify: "Exact payoff amount, fees and income stability.", reading: "The payment is freed only if the debts are settled in full, there are no prepayment costs and the rest of the budget is unchanged." },
        { title: "Invest everything and keep paying", protect: "Full participation in the opportunity.", sacrifice: "Access to savings, including the emergency fund.", depends: "Actual return, redemption terms and continuing monthly cash flow.", risk: "The debt remains. Returns may fall short of the offer and the investment can lose value.", verify: "Redemption period, taxes and fees, loss risk and cash flow after the payment.", reading: "Comparable annual rates show the gap. The contractual cost and the uncertain return have different characteristics." },
        { title: "Keep a reserve and pay the costliest debt", protect: "Part of the savings remains earmarked for surprises.", sacrifice: "Immediate investment and, in many scenarios, a full payoff.", depends: "Amount prepaid, how it is applied to principal and the contractual treatment of prepayment.", risk: "A lower balance can reduce future interest. The payment may stay unchanged and the term may change. Both depend on the loan terms and schedule.", verify: "Whether the prepayment reduces the payment or the term and any prepayment costs.", reading: "The reserve and prepayment capacity move together. The new payment appears only when it can be inferred." },
      ],
    },
    offer: {
      category: "Questionable offer", title: "High returns, referrals and limited spots",
      situation: "A private investment community offers monthly distributions and referral bonuses. The company says it receives and holds the money. The source of returns and full withdrawal terms remain unverified.",
      focus: "Who receives your capital and who is accountable for it?",
      decisions: [
        { title: "Request documents and verify outside the group", protect: "Time to check the offer before committing cash.", sacrifice: "Immediate access to the claimed spot.", depends: "Obtaining documents and corroborating them outside the sales material.", risk: "A short contract or testimonials may inspire confidence without establishing custody or solvency.", verify: "Legal entity, applicable supervisor’s register, custodian, audited accounts and contractual rights.", reading: "The offered rate and the demonstrated rate are separate facts. Verifying who stands behind each promise helps assess counterparty risk." },
        { title: "Enter at the minimum based on a referral", protect: "Access to the advertised terms.", sacrifice: "Availability and control of the transferred capital.", depends: "The counterparty’s ability to pay and fulfil the agreement.", risk: "Early payments do not establish sustainability. The promoter has a financial incentive to recruit.", verify: "Payee, fee formula, withdrawal terms and the party legally responsible.", reading: "The illustrative bonus is based on the minimum subscription. Its contractual basis and who pays it remain to be confirmed." },
        { title: "Wait for independent verification before transferring", protect: "Available capital and room to decide later.", sacrifice: "Access under the currently advertised terms.", depends: "Holding to verification standards under sales pressure.", risk: "The offer could close before you finish evaluating it.", verify: "Economic source of returns, segregated custody, jurisdiction and recourse if withdrawals are suspended.", reading: "This fictional case illustrates missing information. Warning signs prompt questions and do not establish legality." },
      ],
    },
    property: {
      category: "Real estate", title: "Can the rent carry the purchase?",
      situation: "A seller says the apartment nearly pays for itself. The down payment uses most of the available cash and a sale could take several months.",
      focus: "How much cash might you have to contribute each month?",
      decisions: [
        { title: "Buy now", protect: "Immediate access to the property.", sacrifice: "Liquidity and diversification.", depends: "Occupancy, expenses, the payment and the ability to contribute cash.", risk: "Vacancy or higher costs may widen the shortfall and consume the reserve faster.", verify: "Comparable rents, purchase and sale costs, loan terms and actual expenses.", reading: "Cash flow after the payment measures cash in or out. Part of the payment may repay principal." },
        { title: "Buy with a larger reserve", protect: "Capacity to cover vacancies, repairs and surprises.", sacrifice: "Time or borrowing terms.", depends: "Building a larger reserve while keeping the cash requirement manageable.", risk: "A reserve can absorb shortfalls for a time. Monthly cash flow still depends on rent and costs.", verify: "Extra reserve, final price, mortgage terms and closing costs.", reading: "Comparable figures use the same purchase. A larger reserve has no quantified effect until its amount and funding are specified." },
        { title: "Postpone and compare", protect: "Cash, flexibility and time to compare.", sacrifice: "An immediate purchase on current terms.", depends: "Using the time to compare price, rent, financing and alternatives.", risk: "The property could sell or change in price.", verify: "Realistic sale timeline, opportunity cost and vacancy sensitivity.", reading: "With no purchase, opening cash remains available. Property cash flow is shown as a reference for assessing the opportunity." },
      ],
    },
    etf: {
      category: "Stocks / ETFs", title: "Entering after a strong run",
      situation: "An equity ETF has just rallied in this hypothetical case. You worry about missing out, but a loss could change your decision. The emergency fund is separate.",
      focus: "What loss does the position size imply?",
      decisions: [
        { title: "Enter gradually", protect: "Keeps part in cash and spreads entry dates.", sacrifice: "Full participation in an immediate rise.", depends: "Following a schedule and deciding where to hold the uninvested cash.", risk: "Uninvested cash participates less if prices rise. Exposure may differ at a later stage.", verify: "Schedule, contributions, fees and treatment of cash.", reading: "The calculation uses the first tranche’s exposure at the moment of the decline. Cash is unchanged in nominal terms." },
        { title: "Invest everything now", protect: "Full participation in the ETF from day one.", sacrifice: "Room to spread the entry across dates.", depends: "Being able to sustain the position through losses and liquidity needs.", risk: "The entire hypothetical ETF decline affects the available capital.", verify: "Actual time horizon, contributions, monetary tolerance and cash needs.", reading: "The ETF could fall further or fail to recover. The recovery rate is only a mathematical relationship." },
        { title: "Wait for a correction", protect: "Cash remains available before you enter.", sacrifice: "Market participation while you wait.", depends: "A rule for entry, a deadline and a plan if the drop does not occur.", risk: "Prices could rise while you wait or the correction may never occur.", verify: "Entry criteria, use of cash and opportunity cost.", reading: "Cash is assumed unchanged in nominal terms during this shock. Inflation, interest and subsequent changes are outside the calculation." },
      ],
    },
    portfolio: {
      category: "Family portfolio", title: "Many assets, one near-term goal",
      situation: "The family expects to need money in two years. Some want to set it aside. Others prefer to keep or increase exposure to growth assets.",
      focus: "How much of the goal is covered by cash?",
      decisions: [
        { title: "Separate the goal and rebalance", protect: "Availability of the amount set aside for the near-term goal.", sacrifice: "Participation in gains on the reserved amount.", depends: "The goal estimate being enough and the cash being available on time.", risk: "The remaining positions can still lose value. The scenario excludes transaction costs and taxes.", verify: "Goal amount and date, actual availability and rebalancing costs.", reading: "The illustrative allocation raises cash to cover the goal and reduces the six remaining positions proportionately." },
        { title: "Keep the current mix", protect: "Portfolio continuity and avoids rebalancing sales.", sacrifice: "Full cash coverage of the goal.", depends: "Liquidity when the money is needed or flexibility to delay the expense.", risk: "A decline near the spending date could force sales at a loss.", verify: "Goal flexibility, liquidity and family agreement about losses.", reading: "Gold, bonds and other assets serve different functions. Their values can fluctuate and a timely sale is different from cash available today." },
        { title: "Increase equities and crypto", protect: "Participation in potential gains in those asset classes.", sacrifice: "Cash and some of the weight in gold and bonds.", depends: "Funding the goal with less cash and more exposure to losses.", risk: "The gap can widen just when assets need to be sold.", verify: "Final weights, liquidity, costs, taxes and agreement on losses.", reading: "The illustrative allocation reduces cash, gold and bonds by five percentage points each and adds eight to the S&P 500 and seven to crypto." },
      ],
    },
  },
} satisfies Record<PracticeLocale, Record<CaseId, CaseCopy>>;

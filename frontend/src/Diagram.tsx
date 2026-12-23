export default function Diagram() {
  return (
    <div className="diagram">
      <svg viewBox="0 0 680 190" role="img" aria-label="Transformer 编码器解码器架构图">
        <defs>
          <marker id="arr" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
            <path d="M0 0 L6 3 L0 6" fill="none" stroke="currentColor" />
          </marker>
        </defs>
        <g stroke="currentColor" strokeWidth="1.3" fill="none" markerEnd="url(#arr)">
          <path d="M88 96H124" />
          <path d="M286 96H392" />
          <path d="M554 96H592" />
          <path d="M473 168V153" />
        </g>
        <g textAnchor="middle" fontSize="13" fill="var(--fg)">
          <text x="54" y="101">
            输入序列
          </text>
          <text x="628" y="101">
            输出序列
          </text>
          <text x="340" y="83" fontSize="12" fill="var(--sub)">
            交叉注意力
          </text>
          <text x="474" y="182" fontSize="12" fill="var(--sub)">
            目标序列（右移）
          </text>
          {['Encoder', 'Decoder'].map((name, i) => (
            <g
              key={name}
              transform={`translate(${126 + i * 268} 28)`}
              color={i ? 'var(--purple)' : 'var(--accent)'}
            >
              {[8, 4, 0].map((d) => (
                <rect
                  key={d}
                  x={d}
                  y={-d}
                  width="160"
                  height="122"
                  rx="7"
                  fill="var(--paper)"
                  stroke="currentColor"
                  strokeOpacity={d ? 0.46 : 0.9}
                />
              ))}
              <rect width="160" height="122" fill="currentColor" fillOpacity=".065" rx="7" />
              <text x="80" y="25" fill="currentColor" fontSize="14" fontWeight="600">
                {name} × 6
              </text>
              {(i
                ? ['Masked Attention', 'Cross Attention', 'Feed Forward']
                : ['Self-Attention', 'Feed Forward']
              ).map((t, j) => (
                <g key={t} transform={`translate(12 ${36 + j * (i ? 27 : 40)})`}>
                  <rect
                    width="136"
                    height={i ? 22 : 34}
                    fill="currentColor"
                    fillOpacity=".125"
                    rx="4"
                  />
                  <text x="68" y={i ? 15 : 22} fontSize="12">
                    {t}
                  </text>
                </g>
              ))}
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}

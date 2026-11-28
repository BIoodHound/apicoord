import { memo, useLayoutEffect } from 'react'
import SwaggerUI from 'swagger-ui-react'
import 'swagger-ui-react/swagger-ui.css'
import { markCommit } from '../../perf/marks'
import { useStore } from '../../state/store'

// Default export so <PreviewPane> can React.lazy() it: swagger-ui stays out of the initial bundle.

const NO_SUBMIT: never[] = []

function SwaggerView({ spec }: { spec: object }) {
  // Runs once per committed spec object (the parse client only replaces `spec` when its hash changes).
  useLayoutEffect(() => {
    markCommit(useStore.getState().lastSeq)
  }, [spec])
  return (
    <div className="swagger-host">
      <SwaggerUI
        spec={spec}
        supportedSubmitMethods={NO_SUBMIT}
        tryItOutEnabled={false}
        docExpansion="list"
      />
    </div>
  )
}

export default memo(SwaggerView)

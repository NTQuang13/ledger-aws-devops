pipeline {
    agent { label 'built-in' }

    options {
        skipDefaultCheckout()
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    if (!(env.DOCKERHUB_NAMESPACE ==~ /[a-z0-9][a-z0-9_-]*/)) {
                        error('Set DOCKERHUB_NAMESPACE to your Docker Hub namespace.')
                    }
                    if (!(env.APP_PRIVATE_IP ==~ /([0-9]{1,3}\.){3}[0-9]{1,3}/)) {
                        error('Set APP_PRIVATE_IP to the private IPv4 address of App EC2.')
                    }
                    env.RELEASE_SHA = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
                    env.LEDGER_API_IMAGE = "${env.DOCKERHUB_NAMESPACE}/ledger-api:${env.RELEASE_SHA}"
                    env.LEDGER_WEB_IMAGE = "${env.DOCKERHUB_NAMESPACE}/ledger-web:${env.RELEASE_SHA}"
                }
            }
        }

        stage('Build') {
            steps {
                sh 'docker build --target build --output type=cacheonly ./app/web'
            }
        }

        stage('Test') {
            steps {
                sh '''
                    docker run --rm --env CI=true \\
                        --mount "type=bind,source=$PWD/app,target=/source,readonly" \\
                        node:24-alpine sh -ec '
                            cp -R /source/api /tmp/api
                            cp -R /source/web /tmp/web
                            cd /tmp/api
                            npm ci
                            npm test
                            cd /tmp/web
                            npm ci
                            npm test -- --watchAll=false --runInBand
                        '
                '''
            }
        }

        stage('Build images') {
            steps {
                sh '''
                    docker build -t "$LEDGER_API_IMAGE" ./app/api
                    docker build -t "$LEDGER_WEB_IMAGE" ./app/web
                '''
            }
        }

        stage('Push images') {
            steps {
                script {
                    docker.withRegistry('https://index.docker.io/v1/', 'dockerhub-creds') {
                        sh '''
                            docker push "$LEDGER_API_IMAGE"
                            docker push "$LEDGER_WEB_IMAGE"
                        '''
                    }
                }
            }
        }

        stage('Deploy and verify') {
            steps {
                sshagent(credentials: ['app-server-ssh']) {
                    sh '''
                        set -eu
                        archive=$(mktemp)
                        trap 'rm -f "$archive"' EXIT
                        git archive --output="$archive" --format=tar "$RELEASE_SHA" \\
                            compose.yaml app/api/migrations
                        ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 \\
                            -o "UserKnownHostsFile=$HOME/.ssh/ledger-app-known-hosts" \\
                            "ubuntu@$APP_PRIVATE_IP" \\
                            "export DOCKERHUB_NAMESPACE=$DOCKERHUB_NAMESPACE RELEASE_SHA=$RELEASE_SHA;"'
                                set -eu
                                app_root=/opt/ledger-app
                                release_dir="$app_root/jenkins-releases/$RELEASE_SHA"
                                sudo -n test -s "$app_root/.env"
                                sudo -n install -d -m 0755 "$release_dir"
                                sudo -n tar -xf - -C "$release_dir"

                                compose() {
                                    sudo -n env \\
                                        "LEDGER_WEB_IMAGE=$DOCKERHUB_NAMESPACE/ledger-web:$RELEASE_SHA" \\
                                        "LEDGER_API_IMAGE=$DOCKERHUB_NAMESPACE/ledger-api:$RELEASE_SHA" \\
                                        docker compose --project-name ledger-app --env-file "$app_root/.env" \\
                                        -f "$release_dir/compose.yaml" "$@"
                                }

                                compose pull web api
                                compose up -d --no-build --wait --wait-timeout 180
                                curl -fsS --retry 5 --retry-connrefused --max-time 5 http://127.0.0.1:8080/api/readyz
                            ' < "$archive"
                    '''
                }
            }
        }
    }
}
